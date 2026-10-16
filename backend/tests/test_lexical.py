from app.rag.lexical import FINANCE_GLOSSARY, get_index, hybrid_document_hits, tokenize
from app.rag.store import DOCUMENTS
from tests.conftest import fake_vector


def test_tokenize_folds_accents_and_drops_stopwords():
    assert tokenize("Quand la valeur liquidative est-elle publiée ?") == ["valeur", "liquidative", "publiee"]
    assert "2032" in tokenize("ACME HORIZON 2032 FCP")


def test_keyword_match_is_found_even_when_vectors_rank_it_low(store):
    # 30 passages that all "look" like the question to the vector side, and one that answers it.
    question = "Quand la valeur liquidative de ACME HORIZON 2032 est-elle publiée ?"
    for i in range(30):
        store.add(DOCUMENTS, [f"noise{i}"], [f"Valeur liquidative du fonds numéro {i} au 31 décembre."],
                  [fake_vector(question)], [{"filename": f"n{i}.pdf", "page": 1, "title": "Etats financiers"}])
    store.add(DOCUMENTS, ["answer"], ["La valeur liquidative hebdomadaire sera publiée le lundi à 9 h."],
              [fake_vector("unrelated words entirely")],
              [{"filename": "prospectus_horizon_2032.pdf", "page": 10, "title": "PROSPECTUS ACME HORIZON 2032"}])

    vector_only = store.query(DOCUMENTS, fake_vector(question), 25)
    assert "answer" not in [h.id for h in vector_only]  # pure vector search misses it

    hits = hybrid_document_hits(store, question, fake_vector(question), k=6, pool=25)
    answer = next(h for h in hits if h.id == "answer")
    assert answer.metadata["page"] == 10
    assert -1.0 <= answer.similarity <= 1.0  # real cosine similarity, so thresholds still apply


def test_english_question_finds_french_passage_through_the_glossary(store):
    store.add(DOCUMENTS, ["fr"], ["BANQUE EXEMPLE est désignée dépositaire des actifs du fonds."], [fake_vector("x")],
              [{"filename": "p.pdf", "page": 17, "title": "Prospectus"}])
    store.add(DOCUMENTS, ["other"], ["Le fonds est géré par Acme."], [fake_vector("y")],
              [{"filename": "p.pdf", "page": 3, "title": "Prospectus"}])
    index = get_index(store)
    assert [index.ids[i] for i in index.search("Who is the custodian of the fund?", 5, FINANCE_GLOSSARY)][0] == "fr"
    assert "fr" not in [index.ids[i] for i in index.search("Who is the custodian?", 5)]  # no glossary: no bridge


def test_index_is_rebuilt_when_documents_change(store):
    store.add(DOCUMENTS, ["a"], ["premier texte"], [fake_vector("a")], [{"filename": "a.pdf", "page": 1}])
    first = get_index(store)
    assert get_index(store) is first  # cached
    store.add(DOCUMENTS, ["b"], ["second texte"], [fake_vector("b")], [{"filename": "b.pdf", "page": 1}])
    assert get_index(store) is not first and len(get_index(store).ids) == 2
