"""Rebuild the plugin's translation files from its sources: languages/*.pot, the French .po/.mo, and the
JSON file the React pages load (named after build/index.js, so it stays valid across rebuilds).

Strings come from __(), _e(), esc_html__(), esc_html_e(), esc_attr__() and esc_attr_e() calls with the
plugin's text domain in includes/, the main file and src/, plus the plugin header. French translations are
read back from the existing .po, so only new strings need adding: the script lists those with no
translation (they stay in English) and exits with status 1.

    .venv\\Scripts\\python wordpress-plugin\\dev\\update_translations.py
"""
import hashlib
import json
import re
import struct
import sys
from datetime import datetime, timezone
from pathlib import Path

PLUGIN = Path(__file__).resolve().parents[1] / "ai-website-assistant"
DOMAIN = "ai-website-assistant"
LANG_DIR = PLUGIN / "languages"
PO = LANG_DIR / f"{DOMAIN}-fr_FR.po"

CALL = re.compile(
    r"\b(?:__|_e|esc_html__|esc_html_e|esc_attr__|esc_attr_e)\(\s*"
    r"(?P<q>['\"])(?P<text>(?:\\.|(?!(?P=q)).)*)(?P=q)\s*,\s*['\"]" + DOMAIN + r"['\"]",
    re.DOTALL,
)
HEADER_FIELDS = {"Plugin Name": "Plugin Name of the plugin", "Description": "Description of the plugin",
                 "Author": "Author of the plugin"}


def unescape(text: str, quote: str) -> str:
    return re.sub(r"\\(.)", lambda m: m.group(1) if m.group(1) in (quote, "\\") else m.group(0), text)


def source_strings() -> tuple[list[str], set[str]]:
    """All msgids in source order (PHP first), and the ones the React pages use."""
    found: dict[str, None] = {}
    js: set[str] = set()
    main = (PLUGIN / f"{DOMAIN}.php").read_text(encoding="utf-8")
    for field in HEADER_FIELDS:
        if m := re.search(rf"^\s*\*\s*{field}:\s*(.+)$", main, re.MULTILINE):
            found[m.group(1).strip()] = None
    files = [PLUGIN / f"{DOMAIN}.php", *sorted((PLUGIN / "includes").glob("*.php")), *sorted((PLUGIN / "src").rglob("*.js"))]
    for path in files:
        for m in CALL.finditer(path.read_text(encoding="utf-8")):
            text = unescape(m.group("text"), m.group("q"))
            found[text] = None
            if path.suffix == ".js":
                js.add(text)
    return list(found), js


def po_unquote(s: str) -> str:
    return json.loads(s)  # PO strings use the same escapes as JSON for what this plugin needs


def po_quote(s: str) -> str:
    return json.dumps(s, ensure_ascii=False)


def read_po(path: Path) -> dict[str, str]:
    entries, msgid, msgstr, current = {}, None, None, None
    for line in path.read_text(encoding="utf-8").splitlines() + [""]:
        if line.startswith("msgid "):
            if msgid is not None:
                entries[msgid] = msgstr
            msgid, msgstr, current = po_unquote(line[6:]), "", "id"
        elif line.startswith("msgstr "):
            msgstr, current = po_unquote(line[7:]), "str"
        elif line.startswith('"') and current:
            if current == "id":
                msgid += po_unquote(line)
            else:
                msgstr += po_unquote(line)
        elif not line.strip() and msgid is not None:
            entries[msgid] = msgstr
            msgid, current = None, None
    entries.pop("", None)
    return entries


def write_po(path: Path, strings: list[str], translations: dict[str, str] | None, now: str) -> None:
    header = [
        "# This file is distributed under the same license as the AI Website Assistant plugin.",
        'msgid ""', 'msgstr ""',
        f'"Project-Id-Version: AI Website Assistant 1.0.0\\n"',
        '"MIME-Version: 1.0\\n"', '"Content-Type: text/plain; charset=UTF-8\\n"',
        '"Content-Transfer-Encoding: 8bit\\n"', f'"POT-Creation-Date: {now}\\n"', f'"X-Domain: {DOMAIN}\\n"',
    ]
    if translations is not None:
        header[4:4] = ['"Language-Team: French\\n"', '"Language: fr_FR\\n"',
                       '"Plural-Forms: nplurals=2; plural=(n > 1);\\n"', f'"PO-Revision-Date: {now}\\n"']
    lines = header + [""]
    for s in strings:
        if "%" in s:
            lines.append("#, php-format")
        lines += [f"msgid {po_quote(s)}", f"msgstr {po_quote((translations or {}).get(s, ''))}", ""]
    path.write_text("\n".join(lines), encoding="utf-8", newline="\n")


def write_mo(path: Path, translations: dict[str, str]) -> None:
    """GNU gettext .mo (little-endian), entries sorted by msgid, with the header entry first."""
    items = sorted({"": "Content-Type: text/plain; charset=UTF-8\nPlural-Forms: nplurals=2; plural=(n > 1);\n",
                    **translations}.items())
    ids = [k.encode() for k, _ in items]
    strs = [v.encode() for _, v in items]
    n = len(items)
    key_start = 7 * 4 + 16 * n
    offsets, data = [], b""
    for b in ids:
        offsets.append((len(b), key_start + len(data)))
        data += b + b"\0"
    value_start = key_start + len(data)
    value_offsets, values = [], b""
    for b in strs:
        value_offsets.append((len(b), value_start + len(values)))
        values += b + b"\0"
    out = struct.pack("<7I", 0x950412DE, 0, n, 7 * 4, 7 * 4 + 8 * n, 0, 0)
    out += b"".join(struct.pack("<2I", *o) for o in offsets)
    out += b"".join(struct.pack("<2I", *o) for o in value_offsets)
    path.write_bytes(out + data + values)


def main() -> int:
    strings, js = source_strings()
    old = read_po(PO)
    translations = {s: old[s] for s in strings if old.get(s)}
    missing = [s for s in strings if s not in translations]

    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M+0000")
    write_po(LANG_DIR / f"{DOMAIN}.pot", strings, None, now)
    write_po(PO, strings, translations, now)
    write_mo(PO.with_suffix(".mo"), translations)
    js_name = hashlib.md5(b"build/index.js").hexdigest()
    messages = {"": {"domain": "messages", "lang": "fr_FR", "plural-forms": "nplurals=2; plural=(n > 1);"}}
    messages |= {s: [translations[s]] for s in strings if s in js and s in translations}
    (LANG_DIR / f"{DOMAIN}-fr_FR-{js_name}.json").write_text(
        json.dumps({"translation-revision-date": now, "source": "build/index.js", "domain": "messages",
                    "locale_data": {"messages": messages}}, ensure_ascii=False, indent=1),
        encoding="utf-8")

    unused = sorted(set(old) - set(strings))
    print(f"{len(strings)} strings, {len(translations)} translated, {len(unused)} dropped from the old .po")
    for s in missing:
        print("MISSING:", s)
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
