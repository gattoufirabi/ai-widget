"""PDF text extraction with page numbers, plus light cleanup; OCR for scanned pages."""
import logging
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import pymupdf

log = logging.getLogger(__name__)

# A short line that repeats on at least this share of pages is treated as a header/footer.
# (With 2 pages this means "on both pages".)
REPEATED_LINE_RATIO = 0.6
MIN_PAGES_FOR_HEADER_DETECTION = 2
MAX_HEADER_LINE_CHARS = 120
EDGE_LINES = 3  # headers/footers are searched among the first and last 3 lines of each page


@dataclass
class PdfPage:
    number: int  # 1-based, as shown to users in citations
    text: str
    ocr: bool = False  # text read from the page image (scanned page)


@dataclass
class PdfDocument:
    path: Path
    title: str
    pages: list[PdfPage]
    empty_pages: list[int]  # pages with no text, even after OCR (or OCR not configured)


# "..._efd311224" or "..._efd311222_1": "_" is a word character, so no \b here.
_STATEMENTS = re.compile(r"(?:^|[\s_-]+)ef([di])(\d{2})(\d{2})(\d{2})(?:[\s_-]*\d)?$", re.IGNORECASE)


def humanize_filename(stem: str, fund_titles: bool = False) -> str:
    """'tarifs-2026_v2' → 'tarifs 2026 v2'. With fund_titles (SITE_PRESET=finance):
    'acme_croissance_fcp_efd311224' → 'ACME CROISSANCE FCP – états financiers définitifs au 31/12/2024'."""
    period = ""
    match = _STATEMENTS.search(stem) if fund_titles else None
    if match:  # Tunisian fund reporting convention: efd = définitifs (annual), efi = intermédiaires
        kind = "définitifs" if match.group(1).lower() == "d" else "intermédiaires"
        period = f" – états financiers {kind} au {match.group(2)}/{match.group(3)}/20{match.group(4)}"
        stem = stem[: match.start()]
    name = re.sub(r"(?<=\S)-(?=\S)", " ", stem)  # "Strategie-2026" → "Strategie 2026"; keeps " - "
    # "horizon2032" → "horizon 2032": the glued form doesn't match questions about "ACME HORIZON 2032"
    name = re.sub(r"(?<=[^\W\d_])(?=\d)|(?<=\d)(?=[^\W\d_])", " ", name)
    name = re.sub(r"[\s_]+", " ", name).strip(" -")
    if name == name.lower():
        # "fcp atlas cea": fund names read better upper-case; other titles get a capital letter
        name = name.upper() if fund_titles else name[:1].upper() + name[1:]
    return name + period


def document_title(metadata_title: str, path: Path, fund_titles: bool = False) -> str:
    """The file name, unless it is cryptic: embedded PDF titles are often stale or wrong
    (copied templates: "Reporting FCP CEA Mars" on five different fund reports, "Ethan Frome",
    "Microsoft Word - ...")."""
    human = humanize_filename(path.stem, fund_titles)
    meta = re.sub(r"^Microsoft (Word|PowerPoint|Excel) - ", "", metadata_title or "").strip()
    words = re.findall(r"[^\W\d_]{3,}", path.stem)
    # "scan0042", "doc_12345", "0001": no meaningful name (but "FATCA" or "LAB" are fine)
    cryptic = not words or (len(words) == 1 and re.search(r"\d{3,}", path.stem) is not None)
    return meta if cryptic and meta else human


@dataclass(frozen=True)
class OcrConfig:
    """Tesseract OCR through PyMuPDF (MuPDF embeds the engine; only language data is needed)."""
    tessdata: str  # folder with <lang>.traineddata files
    languages: str = "fra+eng"
    dpi: int = 300


# A page with less text than this is treated as scanned (a few stray characters = no text layer).
MIN_TEXT_LAYER_CHARS = 20


def extract_pdf(path: Path, ocr: OcrConfig | None = None, fund_titles: bool = False) -> PdfDocument:
    ocr_pages: set[int] = set()
    with pymupdf.open(path) as doc:
        title = document_title((doc.metadata or {}).get("title", ""), path, fund_titles)
        raw_pages = [page.get_text("text", sort=True) for page in doc]
        if ocr:
            for i, page in enumerate(doc):
                if len(raw_pages[i].strip()) < MIN_TEXT_LAYER_CHARS and page.get_images():
                    try:
                        textpage = page.get_textpage_ocr(language=ocr.languages, dpi=ocr.dpi, full=True,
                                                         tessdata=ocr.tessdata)
                        # No sort=True here: Tesseract already returns reading order, and re-sorting
                        # by coordinates reversed the words on rotated scans.
                        raw_pages[i] = page.get_text("text", textpage=textpage)
                        ocr_pages.add(i + 1)
                    except Exception as exc:  # missing language data, corrupt image...: keep going
                        log.warning("OCR failed on %s page %d: %s", path.name, i + 1, exc)

    page_lines = [
        [line for line in unicodedata.normalize("NFKC", raw).splitlines() if line.strip()]
        for raw in raw_pages
    ]
    repeated = _repeated_edge_lines(page_lines)
    pages: list[PdfPage] = []
    empty: list[int] = []
    for number, lines in enumerate(page_lines, start=1):
        text = clean_text("\n".join(_strip_edges(lines, repeated)))
        if text:
            pages.append(PdfPage(number=number, text=text, ocr=number in ocr_pages))
        else:
            empty.append(number)
    return PdfDocument(path=path, title=title, pages=pages, empty_pages=empty)


def _repeated_edge_lines(page_lines: list[list[str]]) -> set[str]:
    """Short lines found at the top/bottom of most pages: headers, footers, page numbers."""
    if len(page_lines) < MIN_PAGES_FOR_HEADER_DETECTION:
        return set()
    counts: Counter[str] = Counter()
    for lines in page_lines:
        edges = lines[:EDGE_LINES] + lines[-EDGE_LINES:]
        counts.update({_normalize_line(line) for line in edges if len(line.strip()) <= MAX_HEADER_LINE_CHARS})
    threshold = REPEATED_LINE_RATIO * len(page_lines)
    return {line for line, n in counts.items() if n >= threshold}


def _strip_edges(lines: list[str], repeated: set[str]) -> list[str]:
    """Remove repeated lines only at the page edges; the same text mid-page is real content."""
    start, end = 0, len(lines)
    while start < end and start < EDGE_LINES and _normalize_line(lines[start]) in repeated:
        start += 1
    while end > start and len(lines) - end < EDGE_LINES and _normalize_line(lines[end - 1]) in repeated:
        end -= 1
    return lines[start:end]


def _normalize_line(line: str) -> str:
    # Page numbers change from page to page; normalize digits so "Page 3 / 10" still matches.
    return re.sub(r"\d+", "#", line.strip())


def clean_text(raw: str) -> str:
    # NFKC: ligatures (ﬁ → fi) and Arabic presentation forms → normal letters, so search matches.
    text = unicodedata.normalize("NFKC", raw).replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)  # re-join words hyphenated across lines
    # Table-of-contents dot leaders, often with OCR garbage letters mixed in ("....vrvscc.......")
    text = re.sub(r"[.…·_]{4,}(?:[a-zœ]{0,40}[.…·_]{4,})*", " … ", text)
    text = re.sub(r"[ \t ]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)  # keep paragraph breaks, drop runs of blank lines
    return text.strip()
