"""Keyword (BM25) search over PDF passages, combined with vector search (hybrid retrieval).

Vector search finds passages with the same meaning but is weak on exact terms in a corpus where
many documents talk about the same things (e.g. fund reports: "valeur liquidative ... publiée le lundi",
"ACME HORIZON 2032" vs "2033"). BM25 catches those; the two rankings are interleaved.
The index lives in memory (a few thousand passages) and is rebuilt when the collection changes.
"""
import math
import re
import threading
import unicodedata
from collections import Counter
from itertools import zip_longest

from app.rag.store import DOCUMENTS, Hit, VectorStore

K1, B = 1.5, 0.75

STOPWORDS = set("""
le la les l un une des de du d et ou a au aux en dans sur pour par avec sans ce cet cette ces se sa son ses
leur leurs qui que quoi quel quelle quels quelles est sont ete etre avoir a ont il elle ils elles on nous
vous je tu me te mon ma mes ne pas plus quand comment ou y
the a an of to in on for by with and or is are was were be been this that these those what which who whom
how when where do does did can could your you we our it its from at as
""".split())


# SITE_PRESET=finance: French fund documents, visitors who also ask in English. Keyword search can't
# bridge "custodian" and "dépositaire" on its own, so English fund terms in the QUESTION are expanded with
# their French equivalents (folded, as tokenize() produces them). Vector search handles everything else.
FINANCE_GLOSSARY = {
    "custodian": ["depositaire"], "depositary": ["depositaire"], "manager": ["gestionnaire"],
    "nav": ["valeur", "liquidative"], "net": ["nette"], "asset": ["actif"], "assets": ["actif", "actifs"],
    "fee": ["frais", "commission"], "fees": ["frais", "commissions"], "subscription": ["souscription"],
    "subscribe": ["souscription"], "redemption": ["rachat"], "redeem": ["rachat"], "auditor": ["commissaire", "comptes"],
    "prospectus": ["prospectus"], "fund": ["fonds", "fcp"], "funds": ["fonds", "opcvm"], "return": ["rendement"],
    "performance": ["performance", "rendement"], "dividend": ["dividende"], "dividends": ["dividendes"],
    "risk": ["risque"], "shares": ["parts", "actions"], "unit": ["part"], "units": ["parts"],
    "approval": ["agrement"], "license": ["agrement"], "licence": ["agrement"], "minimum": ["minimum", "minimale"],
    "maturity": ["echeance"], "duration": ["duree"], "tax": ["impot", "fiscalite"], "weekly": ["hebdomadaire"],
    "published": ["publiee"], "statements": ["etats", "financiers"], "report": ["rapport"],
    "money": ["capitaux"], "laundering": ["blanchiment"], "sanctions": ["sanctions"], "target": ["cible"],
    "price": ["cours", "prix"], "recommendation": ["recommandation"],
}


GLOSSARIES: dict[str, dict[str, list[str]]] = {"general": {}, "finance": FINANCE_GLOSSARY}


def expand_query(tokens: list[str], glossary: dict[str, list[str]] | None = None) -> list[str]:
    glossary = glossary or {}
    return tokens + [fr for t in tokens for fr in glossary.get(t, [])]


def tokenize(text: str) -> list[str]:
    folded = unicodedata.normalize("NFKD", text.lower())
    folded = "".join(c for c in folded if not unicodedata.combining(c))
    return [t for t in re.findall(r"[a-z0-9]+", folded) if t not in STOPWORDS and (len(t) > 1 or t.isdigit())]


class LexicalIndex:
    def __init__(self, ids: list[str], texts: list[str], metadatas: list[dict], embeddings: list[list[float]]):
        self.ids, self.texts, self.metadatas, self.embeddings = ids, texts, metadatas, embeddings
        docs = [tokenize(f"{m.get('title', '')} {t}") for t, m in zip(texts, metadatas)]
        self.tf = [Counter(d) for d in docs]
        self.lengths = [len(d) for d in docs]
        self.avg_len = (sum(self.lengths) / len(docs)) if docs else 1.0
        df = Counter(term for d in docs for term in set(d))
        n = len(docs)
        self.idf = {term: math.log(1 + (n - f + 0.5) / (f + 0.5)) for term, f in df.items()}

    def search(self, query: str, k: int, glossary: dict[str, list[str]] | None = None) -> list[int]:
        """Positions of the k best passages (BM25), best first."""
        terms = [t for t in set(expand_query(tokenize(query), glossary)) if t in self.idf]
        if not terms:
            return []
        scores = []
        for i, tf in enumerate(self.tf):
            s = 0.0
            for t in terms:
                f = tf.get(t)
                if f:
                    s += self.idf[t] * f * (K1 + 1) / (f + K1 * (1 - B + B * self.lengths[i] / self.avg_len))
            if s > 0:
                scores.append((s, i))
        return [i for _, i in sorted(scores, reverse=True)[:k]]


_cache: dict[int, tuple[tuple, LexicalIndex]] = {}
_lock = threading.Lock()


def get_index(store: VectorStore) -> LexicalIndex:
    """Cached per store; rebuilt when the set of passage ids changes (upload, delete, re-index)."""
    col = store.collection(DOCUMENTS)
    ids = col.get(include=[])["ids"]
    key = (len(ids), hash(tuple(sorted(ids))))
    with _lock:
        cached = _cache.get(id(store))
        if cached and cached[0] == key:
            return cached[1]
        data = col.get(include=["documents", "metadatas", "embeddings"])
        index = LexicalIndex(data["ids"], data["documents"], data["metadatas"], [list(e) for e in data["embeddings"]])
        _cache[id(store)] = (key, index)
        return index


def cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na, nb = math.sqrt(sum(x * x for x in a)), math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na and nb else 0.0


def hybrid_document_hits(store: VectorStore, query: str, embedding: list[float], k: int, pool: int,
                         glossary: dict[str, list[str]] | None = None) -> list[Hit]:
    """k passages taken alternately from the vector ranking and the BM25 ranking (duplicates skipped).

    Interleaving, not rank fusion: when the answer is only found by keywords (vector search ranks
    it beyond the pool), fusion lets passages that are mediocre in both lists outrank it; here a
    strong keyword match is always among the first two. Every hit carries its true cosine
    similarity, so the similarity thresholds downstream still apply."""
    vector_hits = store.query(DOCUMENTS, embedding, pool)
    index = get_index(store)
    if not index.ids:
        return vector_hits[:k]
    keyword_hits = [
        Hit(index.ids[i], index.texts[i], index.metadatas[i], cosine(embedding, index.embeddings[i]))
        for i in index.search(query, pool, glossary)
    ]
    hits, seen = [], set()
    for pair in zip_longest(vector_hits, keyword_hits):
        for h in pair:
            if h is not None and h.id not in seen and len(hits) < k:
                seen.add(h.id)
                hits.append(h)
    return hits
