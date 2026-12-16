"""Shared paths and loaders for the scenario tests (run with unittest discover -s scenario/workflows/tests).

Importing this module puts scenario/workflows on sys.path, so `import gwm` and `import build_fabric_payloads`
work in every test module.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
WORKFLOWS = ROOT / "scenario" / "workflows"
if str(WORKFLOWS) not in sys.path:
    sys.path.insert(0, str(WORKFLOWS))

import build_fabric_payloads as build  # noqa: E402
from gwm import Contract  # noqa: E402

DATA = ROOT / "scenario" / "data"
KNOWLEDGE = ROOT / "scenario" / "knowledge"
CONTRACT_FILE = build.CONTRACT
FIXTURES = build.FIXTURES
CASE_RECORDS = DATA / "case-records" / "gwm.json"
MAIL = DATA / "work-messages" / "gwm"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def contract_document():
    """The parsed table contract, as GWM_CONTRACT holds it; a fresh copy every call."""
    return read(CONTRACT_FILE)


def contract():
    return Contract(contract_document())


def fixtures():
    """GWM_FIXTURES: {"as_of_date", "tables", "catalogs"}; a fresh copy every call."""
    return build.load_fixtures()


def corpus():
    """GWM_KNOWLEDGE: corpus documents by path relative to scenario/knowledge (gwm/...)."""
    return build.load_knowledge()


def by_key(rows, key):
    return {row[key]: row for row in rows}


__all__ = ["CASE_RECORDS", "CONTRACT_FILE", "DATA", "FIXTURES", "KNOWLEDGE", "MAIL", "ROOT", "WORKFLOWS", "by_key",
           "contract", "contract_document", "corpus", "fixtures", "read"]
