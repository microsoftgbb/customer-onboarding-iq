#!/usr/bin/env python3
"""Render reviewed scenario payloads into Fabric notebooks between generated markers.

Fabric notebooks cannot import repository modules, so a notebook that needs the
table contract, the GWM fixtures, the knowledge corpus or the tested workflow
package carries them as generated code between markers:

    # BEGIN GENERATED coiq:<block> - scenario/workflows/build_fabric_payloads.py; do not edit
    ...
    # END GENERATED coiq:<block>

Blocks: coiq:contract (GWM_CONTRACT), coiq:fixtures (GWM_FIXTURES: baseline tables
and catalogs), coiq:knowledge (GWM_KNOWLEDGE: the corpus under scenario/knowledge/gwm,
keyed by path relative to scenario/knowledge) and coiq:workflows (the `gwm` package).
Run without arguments to rewrite every block; --check exits 1 when a notebook differs
from its sources.
"""

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PACKAGE = ROOT / "scenario" / "workflows" / "gwm"
CONTRACT = ROOT / "scenario" / "data" / "contracts" / "gwm-tables.v1.json"
FIXTURES = ROOT / "scenario" / "data" / "fixtures" / "gwm"
KNOWLEDGE = ROOT / "scenario" / "knowledge"
CORPUS = "gwm"
# Dependency order; the package's __init__ runs last.
MODULES = ("contracts", "receipts", "knowledge", "lakehouse")
BEGIN = re.compile(r"^# BEGIN GENERATED (coiq:[a-z_]+)(?: .*)?$")
END = re.compile(r"^# END GENERATED (coiq:[a-z_]+)$")
NOTICE = "scenario/workflows/build_fabric_payloads.py; do not edit"


class PayloadError(Exception):
    pass


def _raw(text):
    if "'''" in text or text.endswith("\\"):
        raise PayloadError("payload text cannot be embedded in a raw triple-quoted string")
    return f"r'''{text}'''"


def _json(value):
    return json.dumps(value, indent=1, sort_keys=True, ensure_ascii=True)


def load_fixtures(directory=FIXTURES):
    """{"as_of_date": ..., "tables": baseline rows by table, "catalogs": rows by catalog}."""
    tables, catalogs, as_of = {}, {}, set()
    for path in sorted(directory.glob("*.json")):
        document = json.loads(path.read_text(encoding="utf-8"))
        as_of.add(document["as_of_date"])
        if "table" in document:
            target, name = tables, document["table"]
        elif "catalog" in document:
            target, name = catalogs, document["catalog"]
        else:
            raise PayloadError(f"{path.name}: neither a table fixture nor a catalog")
        if name in target:
            raise PayloadError(f"{path.name}: {name} has another fixture file")
        target[name] = document["rows"]
    if len(as_of) != 1:
        raise PayloadError("fixtures need one as_of_date")
    return {"as_of_date": as_of.pop(), "tables": tables, "catalogs": catalogs}


def load_knowledge(directory=KNOWLEDGE):
    """Corpus documents under gwm/, by path relative to scenario/knowledge; README files are not documents."""
    return {path.relative_to(directory).as_posix(): path.read_text(encoding="utf-8")
            for path in sorted((directory / CORPUS).rglob("*.md")) if path.name != "README.md"}


def package_sources(package=PACKAGE):
    present = sorted(path.stem for path in package.glob("*.py") if path.stem != "__init__")
    if present != sorted(MODULES):
        raise PayloadError(f"update MODULES: the package has {present}, the builder embeds {sorted(MODULES)}")
    names = [f"gwm.{module}" for module in MODULES] + ["gwm"]
    files = [package / f"{module}.py" for module in MODULES] + [package / "__init__.py"]
    return {name: path.read_text(encoding="utf-8") for name, path in zip(names, files)}


def render(block):
    if block == "coiq:contract":
        contract = json.loads(CONTRACT.read_text(encoding="utf-8"))
        return ("import json as _coiq_json\n\n"
                f"GWM_CONTRACT = _coiq_json.loads({_raw(_json(contract))})\n")
    if block == "coiq:fixtures":
        return ("import json as _coiq_json\n\n"
                f"GWM_FIXTURES = _coiq_json.loads({_raw(_json(load_fixtures()))})\n")
    if block == "coiq:knowledge":
        return ("import json as _coiq_json\n\n"
                f"GWM_KNOWLEDGE = _coiq_json.loads({_raw(_json(load_knowledge()))})\n")
    if block == "coiq:workflows":
        entries = "".join(f"    {name!r}: {_raw(source)},\n" for name, source in package_sources().items())
        return (
            "import sys as _coiq_sys\n"
            "import types as _coiq_types\n\n"
            "_COIQ_SOURCES = {\n" + entries + "}\n\n\n"
            "def _coiq_install():\n"
            "    package = _coiq_types.ModuleType(\"gwm\")\n"
            "    package.__path__ = []\n"
            "    package.__package__ = \"gwm\"\n"
            "    _coiq_sys.modules[\"gwm\"] = package\n"
            "    for name, source in _COIQ_SOURCES.items():\n"
            "        module = package if name == \"gwm\" else _coiq_types.ModuleType(name)\n"
            "        module.__package__ = \"gwm\"\n"
            "        _coiq_sys.modules[name] = module\n"
            "        exec(compile(source, f\"<generated {name}>\", \"exec\"), module.__dict__)\n"
            "        if module is not package:\n"
            "            setattr(package, name.rsplit(\".\", 1)[1], module)\n"
            "    return package\n\n\n"
            "gwm = _coiq_install()\n"
        )
    raise PayloadError(f"unknown generated block {block!r}")


def rewrite(text, label):
    """The notebook text with every generated block re-rendered, and the block names."""
    lines = text.splitlines(keepends=True)
    output, blocks, current = [], [], None
    for number, line in enumerate(lines, start=1):
        stripped = line.rstrip("\r\n")
        begin, end = BEGIN.match(stripped), END.match(stripped)
        if begin:
            if current:
                raise PayloadError(f"{label}:{number}: {begin.group(1)} starts inside {current}")
            current = begin.group(1)
            blocks.append(current)
            output.append(f"# BEGIN GENERATED {current} - {NOTICE}\n")
            output.append(render(current))
        elif end:
            if end.group(1) != current:
                raise PayloadError(f"{label}:{number}: {end.group(1)} ends without its BEGIN marker")
            output.append(f"# END GENERATED {current}\n")
            current = None
        elif current is None:
            output.append(line)
    if current:
        raise PayloadError(f"{label}: {current} has no END marker")
    return "".join(output), blocks


def notebooks(workspace):
    return sorted(workspace.glob("*.Notebook/notebook-content.py"))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="fail when a notebook differs from its sources")
    parser.add_argument("--workspace", type=Path, default=ROOT / "workspace", help="Fabric item folder to scan")
    args = parser.parse_args(argv)
    drifted, total = [], 0
    try:
        for path in notebooks(args.workspace):
            text = path.read_text(encoding="utf-8")
            rendered, blocks = rewrite(text, path.relative_to(args.workspace).as_posix())
            total += len(blocks)
            if rendered != text:
                drifted.append(path)
                if not args.check:
                    path.write_text(rendered, encoding="utf-8")
    except PayloadError as error:
        print(f"error: {error}", file=sys.stderr)
        return 2
    names = ", ".join(path.parent.name for path in drifted)
    if args.check and drifted:
        print(f"Generated payloads are stale in: {names}. Run python3 scenario/workflows/build_fabric_payloads.py.",
              file=sys.stderr)
        return 1
    print(f"{total} generated block(s); " + (f"updated {names}." if drifted else "up to date."))
    return 0


if __name__ == "__main__":
    sys.exit(main())
