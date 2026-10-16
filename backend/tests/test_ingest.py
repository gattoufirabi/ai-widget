from pathlib import Path

import pymupdf
import pytest

from app.rag.ingest_pdf import ingest_file, sync_folder
from app.rag.pdf import clean_text, extract_pdf
from app.rag.store import DOCUMENTS
from tests.conftest import FakeLLM, make_pdf


def test_clean_text_joins_hyphenated_words_and_collapses_space():
    assert clean_text("infor-\nmation   is\n\n\n\nhere") == "information is\n\nhere"


def test_extract_keeps_page_numbers_and_drops_repeated_header_footer(tmp_path):
    pdf = make_pdf(tmp_path / "guide.pdf", ["Alpha content.", "Beta content.", "Gamma content."],
                   title="Guide", header="ACME CONFIDENTIAL")
    doc = extract_pdf(pdf)
    assert doc.title == "Guide"  # from the file name (guide.pdf), not the metadata
    assert [p.number for p in doc.pages] == [1, 2, 3]
    assert "Beta content." in doc.pages[1].text
    assert all("ACME CONFIDENTIAL" not in p.text and "Page" not in p.text for p in doc.pages)


def test_blank_pages_are_reported_not_indexed(tmp_path):
    pdf = make_pdf(tmp_path / "scan.pdf", ["Real text.", ""])
    doc = extract_pdf(pdf)
    assert [p.number for p in doc.pages] == [1]
    assert doc.empty_pages == [2]


def test_ingest_is_idempotent_and_replaces_changed_files(settings, store):
    root = settings.pdf_path
    pdf = make_pdf(root / "hours.pdf", ["We are open from 8:30 to 17:30."])
    llm = FakeLLM()

    first = ingest_file(pdf, root, store, llm, settings)
    assert (first.status, first.chunks) == ("added", 1)
    meta = store.collection(DOCUMENTS).get(include=["metadatas"])["metadatas"][0]
    assert meta["filename"] == "hours.pdf" and meta["page"] == 1

    assert ingest_file(pdf, root, store, llm, settings).status == "unchanged"
    assert store.collection(DOCUMENTS).count() == 1

    make_pdf(pdf, ["New hours: 9:00 to 18:00.", "Closed on Sundays."])
    updated = ingest_file(pdf, root, store, llm, settings)
    assert (updated.status, updated.chunks) == ("updated", 2)
    texts = store.collection(DOCUMENTS).get()["documents"]
    assert len(texts) == 2 and not any("8:30" in t for t in texts)


def test_changed_chunk_settings_trigger_reindex(settings, store):
    root = settings.pdf_path
    pdf = make_pdf(root / "a.pdf", ["Some text."])
    ingest_file(pdf, root, store, FakeLLM(), settings)
    changed = settings.model_copy(update={"chunk_max_chars": 500})
    assert ingest_file(pdf, root, store, FakeLLM(), changed).status == "updated"
    assert store.collection(DOCUMENTS).count() == 1


def test_two_page_document_header_is_removed_but_long_lines_kept(tmp_path):
    long_line = "This sentence is repeated on both pages but it is a real paragraph of content, " * 2
    pages = [f"{n} intro.\n{long_line}\n{n} detail one.\n{n} detail two.\n{n} closing." for n in ("First", "Second")]
    pdf = make_pdf(tmp_path / "two.pdf", pages, header="SAMPLE HEADER")
    doc = extract_pdf(pdf)
    assert all("SAMPLE HEADER" not in p.text for p in doc.pages)
    assert all("real paragraph" in p.text for p in doc.pages)


def test_document_titles_come_from_file_names_not_stale_metadata():
    from functools import partial
    from pathlib import Path

    from app.rag import pdf
    document_title = partial(pdf.document_title, fund_titles=True)  # SITE_PRESET=finance (Acme)
    assert document_title("ACME EPARGNANT FCP", Path("ACME CROISSANCE FCP.pdf")) == "ACME CROISSANCE FCP"
    assert document_title("Reporting FCP CEA Mars", Path("Reporting ACME Epargne Actions FCP - 2025.pdf")) == \
        "Reporting ACME Epargne Actions FCP - 2025"
    assert document_title("Microsoft Word - ACME CROISSANCE FCP", Path("acme_croissance_fcp_efd311224.pdf")) == \
        "ACME CROISSANCE FCP – états financiers définitifs au 31/12/2024"
    assert document_title("Ethan Frome", Path("atlas_sicav_plus_efi300925.pdf")) == \
        "ATLAS SICAV PLUS – états financiers intermédiaires au 30/09/2025"
    assert document_title("", Path("acme_equilibre_fcp_efd311222_1.pdf")) == \
        "ACME EQUILIBRE FCP – états financiers définitifs au 31/12/2022"
    assert document_title("Rapport annuel 2025", Path("scan0042.pdf")) == "Rapport annuel 2025"  # cryptic name
    assert document_title("", Path("prospectus_op_acme_horizon2032_fcp_fr.pdf")) == "PROSPECTUS OP ACME HORIZON 2032 FCP FR"
    # Other businesses: no fund-report decoding, no upper-casing
    assert pdf.document_title("", Path("menu_ete_efd311224.pdf")) == "Menu ete efd 311224"
    assert pdf.document_title("", Path("tarifs-2026.pdf")) == "Tarifs 2026"


TESSDATA = Path(__file__).resolve().parents[2] / "data" / "tessdata"


def make_scanned_pdf(path: Path, text: str) -> Path:
    """A PDF whose page is only an image of text (what a scanner produces): no text layer."""
    src = pymupdf.open()
    src.new_page().insert_textbox(pymupdf.Rect(50, 60, 550, 300), text, fontsize=16)
    pix = src[0].get_pixmap(dpi=200)
    scan = pymupdf.open()
    scan.new_page().insert_image(scan[0].rect, pixmap=pix)
    path.parent.mkdir(parents=True, exist_ok=True)
    scan.save(path)
    return path


@pytest.mark.skipif(not (TESSDATA / "fra.traineddata").exists(), reason="Tesseract language data not installed")
def test_scanned_pages_are_read_with_ocr(tmp_path):
    from app.rag.pdf import OcrConfig
    pdf = make_scanned_pdf(tmp_path / "prospectus.pdf", "Montant initial : 100.000 dinars. Dépositaire : BANQUE EXEMPLE.")
    assert extract_pdf(pdf).empty_pages == [1]  # no OCR: nothing to read
    doc = extract_pdf(pdf, OcrConfig(str(TESSDATA)))
    assert doc.empty_pages == [] and doc.pages[0].ocr
    assert "BANQUE EXEMPLE" in doc.pages[0].text and "dinars" in doc.pages[0].text


def test_ocr_needs_language_data_and_changes_the_pipeline_signature(settings, tmp_path):
    from app.rag.ingest_pdf import ocr_config, pipeline_signature
    folder = tmp_path / "tessdata"
    folder.mkdir()
    with_ocr = settings.model_copy(update={"ocr_tessdata_dir": folder})
    assert ocr_config(with_ocr) is None  # fra/eng .traineddata missing → OCR off, no crash
    (folder / "fra.traineddata").write_bytes(b"x")
    (folder / "eng.traineddata").write_bytes(b"x")
    assert ocr_config(with_ocr) is not None
    assert pipeline_signature(with_ocr) != pipeline_signature(settings)  # enabling OCR re-indexes scans


def test_table_of_contents_dot_leaders_are_collapsed():
    assert clean_text("1.4 COMMISSAIRE AUX COMPTES.......vesnrosvere.........ess J") == "1.4 COMMISSAIRE AUX COMPTES … ess J"
    assert clean_text("Version 2.1.3 ... fin") == "Version 2.1.3 ... fin"  # short runs untouched


def test_ligatures_are_normalized():
    assert clean_text("ﬁrst oﬀer") == "first offer"


def test_sync_folder_adds_and_removes_documents(settings, store):
    root = settings.pdf_path
    make_pdf(root / "a.pdf", ["Document A."])
    b = make_pdf(root / "sub" / "b.pdf", ["Document B."])
    llm = FakeLLM()

    results = {r.filename: r.status for r in sync_folder(root, store, llm, settings)}
    assert results == {"a.pdf": "added", "sub/b.pdf": "added"}

    b.unlink()
    results = {r.filename: r.status for r in sync_folder(root, store, llm, settings)}
    assert results == {"a.pdf": "unchanged", "sub/b.pdf": "removed"}
    assert set(store.distinct(DOCUMENTS, "filename")) == {"a.pdf"}
