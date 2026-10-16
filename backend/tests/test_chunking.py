import pytest

from app.rag.chunking import chunk_text


def test_short_text_is_one_chunk():
    assert chunk_text("Hello world.", 100, 20) == ["Hello world."]


def test_empty_text_gives_no_chunks():
    assert chunk_text("  \n\n ", 100, 20) == []


def test_chunks_respect_max_size_and_cover_all_paragraphs():
    paras = [f"Paragraph {i} " + "word " * 15 for i in range(20)]
    chunks = chunk_text("\n\n".join(paras), max_chars=300, overlap_chars=60)
    assert len(chunks) > 1
    assert all(len(c) <= 300 for c in chunks)
    joined = "\n".join(chunks)
    assert all(p.strip() in joined for p in paras)


def test_consecutive_chunks_overlap():
    paras = [f"P{i} " + "x" * 40 for i in range(15)]
    chunks = chunk_text("\n\n".join(paras), max_chars=200, overlap_chars=60)
    for prev, nxt in zip(chunks, chunks[1:]):
        assert prev.splitlines()[-1] == nxt.splitlines()[0]


def test_oversized_paragraph_is_split_by_sentence_then_by_words():
    long_para = " ".join(f"Sentence number {i} is here." for i in range(40)) + " " + "y" * 500
    chunks = chunk_text(long_para, max_chars=200, overlap_chars=40)
    assert all(len(c) <= 200 for c in chunks)
    assert "Sentence number 0 is here." in chunks[0]


def test_arabic_sentence_boundaries():
    text = "هذا نص طويل؟ " * 40
    chunks = chunk_text(text, max_chars=120, overlap_chars=20)
    assert all(len(c) <= 120 for c in chunks)


def test_overlap_must_be_smaller_than_max():
    with pytest.raises(ValueError):
        chunk_text("abc", 100, 100)
