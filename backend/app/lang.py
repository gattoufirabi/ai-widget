"""Tiny FR/EN/AR language guess (stopword counts + Arabic script). Good enough to prefer website pages
in the visitor's language; not a general language detector."""
import re

_WORD = re.compile(r"[a-zàâçéèêëîïôûùüÿœæ']+", re.IGNORECASE)
_ARABIC = re.compile(r"[؀-ۿ]")
_FRENCH_LETTERS = re.compile(r"[àâçéèêëîïôûùœ]", re.IGNORECASE)

STOPWORDS = {
    "fr": {"le", "la", "les", "des", "un", "une", "est", "et", "en", "du", "de", "pour", "que", "qui", "vous",
           "nous", "votre", "vos", "avec", "sur", "dans", "par", "au", "aux", "ce", "cette", "sont", "pas",
           "comment", "quel", "quelle", "quels", "où", "quand", "avez", "êtes", "je", "mon", "ma", "mes",
           "elle", "il", "ils", "été", "peut", "puis", "pouvez", "chez", "aussi", "très"},
    # no "a"/"i": ambiguous with French ("il a", "a-t-elle")
    "en": {"the", "an", "is", "are", "and", "of", "to", "in", "for", "with", "on", "by", "your", "you",
           "we", "our", "this", "that", "what", "how", "where", "when", "which", "do", "does", "can", "i",
           "my", "it", "be", "have", "has", "from", "at", "or"},
}


def detect_lang(text: str) -> str | None:
    if not text:
        return None
    arabic = len(_ARABIC.findall(text))
    words = [w.lower() for w in _WORD.findall(text)]
    if arabic > len(words):
        return "ar"
    scores = {lang: sum(w in stop for w in words) for lang, stop in STOPWORDS.items()}
    scores["fr"] += len(_FRENCH_LETTERS.findall(text)) // 2  # é, è, ç... are a strong French signal
    best = max(scores, key=scores.get)
    if scores[best] == 0 or scores["fr"] == scores["en"]:
        return None
    return best
