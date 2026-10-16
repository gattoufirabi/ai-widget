"""Split page text into overlapping chunks. Chunks never span pages, so each cites one page."""
import re

_SENTENCE_END = re.compile(r"(?<=[.!?؟…])\s+")


def chunk_text(text: str, max_chars: int, overlap_chars: int) -> list[str]:
    if overlap_chars >= max_chars:
        raise ValueError("overlap_chars must be smaller than max_chars")

    units = _split_units(text, max_chars)
    chunks: list[str] = []
    current: list[str] = []
    size = 0

    for unit in units:
        added = len(unit) + (1 if current else 0)
        if current and size + added > max_chars:
            chunks.append("\n".join(current))
            current, size = _overlap_tail(current, overlap_chars)
            added = len(unit) + (1 if current else 0)
            # The carried-over tail plus this unit may still be too long: drop the tail.
            if size + added > max_chars:
                current, size, added = [], 0, len(unit)
        current.append(unit)
        size += added

    if current:  # always holds at least one unit not yet emitted
        chunks.append("\n".join(current))
    return chunks


def _split_units(text: str, max_chars: int) -> list[str]:
    """Paragraphs, falling back to sentences, then hard splits, so no unit exceeds max_chars."""
    units: list[str] = []
    for para in (p.strip() for p in re.split(r"\n\s*\n", text)):
        if not para:
            continue
        if len(para) <= max_chars:
            units.append(para)
            continue
        for sentence in _SENTENCE_END.split(para):
            while len(sentence) > max_chars:
                cut = sentence.rfind(" ", 0, max_chars)
                cut = cut if cut > max_chars // 2 else max_chars
                units.append(sentence[:cut].strip())
                sentence = sentence[cut:].strip()
            if sentence:
                units.append(sentence)
    return units


def _overlap_tail(units: list[str], overlap_chars: int) -> tuple[list[str], int]:
    """Last units of the previous chunk, up to overlap_chars, to start the next chunk."""
    tail: list[str] = []
    size = 0
    for unit in reversed(units):
        added = len(unit) + (1 if tail else 0)
        if size + added > overlap_chars:
            break
        tail.insert(0, unit)
        size += added
    return tail, size
