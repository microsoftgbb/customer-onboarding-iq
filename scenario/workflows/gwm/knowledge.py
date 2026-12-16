"""The governed knowledge corpus that SeedGwm writes to OneLake, where Foundry IQ indexes it by folder.

Every Markdown document under scenario/knowledge/gwm/<folder>/ is written to the lakehouse at
Files/gwm/<folder>/<file>: published, archived and draft versions alike. Each knowledge source
indexes one OneLake folder, so a document's folder decides whether an agent can find it, and its
front matter must agree with that folder. A corpus that breaks a rule is refused, never written.

Front matter is simple `key: value` lines between --- lines; values are strings, or None for null.
"""

import re

from .contracts import parse_date

ROOT = "gwm"
REQUIRED = ("doc_id", "version", "title", "library", "folder", "status", "effective_from", "effective_to", "owner",
            "citation")
NULLABLE = ("effective_from", "effective_to")
STATUSES = ("published", "archived", "draft")
# The status every document in a folder must have, by the folder's last segment; any other folder is published.
FOLDER_STATUS = {"archive": "archived", "drafts": "draft"}
DOC_ID = re.compile(r"[A-Z][A-Z0-9-]*")
VERSION = re.compile(r"[0-9]+(\.[0-9]+)*")
SEGMENT = re.compile(r"[a-z0-9][a-z0-9-]*")
_LINE = re.compile(r"([A-Za-z_][A-Za-z0-9_]*):(?:[ \t]+(.*))?")
_NULLS = ("", "~", "null", "Null", "NULL")


def _scalar(raw, number):
    raw = raw.strip()
    if raw[:1] in ("'", '"'):
        end = raw.find(raw[0], 1)
        if end < 0:
            raise ValueError(f"line {number}: unterminated quoted value")
        rest = raw[end + 1:].strip()
        if rest and not rest.startswith("#"):
            raise ValueError(f"line {number}: text after a quoted value")
        return raw[1:end]
    value = "" if raw.startswith("#") else re.split(r"[ \t]#", raw, maxsplit=1)[0].rstrip()
    return None if value in _NULLS else value


def front_matter(text):
    """The front-matter mapping of a document. Blank lines and # comments are ignored; nesting is refused."""
    lines = text.split("\n")
    if lines[0].rstrip("\r") != "---":
        raise ValueError("a document starts with front matter between --- lines")
    values = {}
    for number, raw in enumerate(lines[1:], start=2):
        line = raw.rstrip("\r")
        if line.rstrip() == "---":
            return values
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        match = _LINE.fullmatch(line)
        if not match:
            raise ValueError(f"line {number}: front matter is simple 'key: value' lines")
        key = match.group(1)
        if key in values:
            raise ValueError(f"line {number}: duplicate key {key}")
        values[key] = _scalar(match.group(2) or "", number)
    raise ValueError("front matter has no closing ---")


def expected_status(folder):
    return FOLDER_STATUS.get(folder.rsplit("/", 1)[-1], "published")


def lakehouse_path(path):
    """Files path of a corpus document given relative to scenario/knowledge (gwm/<folder>/<file>)."""
    return f"Files/{path}"


def _location(path):
    """(folder, file name) of gwm/<folder>/<file>.md, or None when the path is not a corpus document path."""
    parts = path.split("/")
    if len(parts) < 3 or parts[0] != ROOT or not parts[-1].endswith(".md"):
        return None
    if not all(SEGMENT.fullmatch(part) for part in parts[1:-1]):
        return None
    return "/".join(parts[1:-1]), parts[-1]


def _document_problems(path, text, seen):
    location = _location(path)
    if location is None:
        return [f"{path}: a document lives at gwm/<folder>/<doc_id>_v<version>.md"]
    folder, name = location
    try:
        meta = front_matter(text)
    except ValueError as error:
        return [f"{path}: {error}"]
    missing = [key for key in REQUIRED if key not in meta]
    empty = [key for key in REQUIRED if key in meta and key not in NULLABLE and meta[key] is None]
    found = [f"{path}: front matter lacks {', '.join(missing)}"] if missing else []
    found += [f"{path}: front matter has no value for {', '.join(empty)}"] if empty else []
    if found:
        return found
    if meta["folder"] != folder:
        found.append(f"{path}: front matter folder is {meta['folder']!r}, but the file is in {folder!r}")
    if meta["status"] not in STATUSES:
        found.append(f"{path}: status {meta['status']!r} is not one of {list(STATUSES)}")
    elif meta["status"] != expected_status(folder):
        found.append(f"{path}: a document in {folder} must be {expected_status(folder)}, not {meta['status']}")
    if not DOC_ID.fullmatch(meta["doc_id"]):
        found.append(f"{path}: doc_id {meta['doc_id']!r} is not upper case letters, digits and hyphens")
    if not VERSION.fullmatch(meta["version"]):
        found.append(f"{path}: version {meta['version']!r} is not numbers separated by dots")
    if name != f"{meta['doc_id']}_v{meta['version']}.md":
        found.append(f"{path}: the file name must be {meta['doc_id']}_v{meta['version']}.md")
    identity = (meta["doc_id"], meta["version"])
    if identity in seen:
        found.append(f"{path}: {meta['doc_id']} version {meta['version']} is also {seen[identity]}")
    else:
        seen[identity] = path
    dates = {}
    for key in NULLABLE:
        if meta[key] is not None:
            try:
                dates[key] = parse_date(meta[key])
            except ValueError:
                found.append(f"{path}: {key} {meta[key]!r} is not an ISO date or null")
    if len(dates) == 2 and dates["effective_from"] > dates["effective_to"]:
        found.append(f"{path}: effective_from is after effective_to")
    return found


def corpus_problems(knowledge):
    """Every rule a corpus breaks. `knowledge` maps paths relative to scenario/knowledge (gwm/...) to text."""
    found, seen = [], {}
    for path in sorted(knowledge):
        found += _document_problems(path, knowledge[path], seen)
    return found


def documents(knowledge):
    """Every corpus document, archived and draft included, in path order; refuses a corpus that breaks a rule."""
    problems = corpus_problems(knowledge)
    if problems:
        raise ValueError("The knowledge corpus breaks its rules: " + "; ".join(problems[:20]))
    result = []
    for path in sorted(knowledge):
        meta = front_matter(knowledge[path])
        result.append({
            "path": path,
            "files_path": lakehouse_path(path),
            "text": knowledge[path],
            "doc_id": meta["doc_id"],
            "version": meta["version"],
            "status": meta["status"],
            "folder": meta["folder"],
            "title": meta["title"],
            "library": meta["library"],
            "citation": meta["citation"],
            "owner": meta["owner"],
            "effective_from": meta["effective_from"],
            "effective_to": meta["effective_to"],
        })
    return result
