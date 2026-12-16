"""Woodgrove GWM demo rules: the GwmData table contract, client receipts, the knowledge corpus and the lakehouse.

Standard library only, Python 3.10+. build_fabric_payloads.py embeds this package in the SeedGwm and
VerifyGwm notebooks, so Fabric runs the same tested code that computes client_receipts and checks
the corpus here.
"""

from .contracts import CONTRACT_NAME, TYPES, Contract, format_decimal, insert_only, parse_decimal, pascal_case
from .receipts import amount_due, client_receipts, holder_problems, money_from_outside
from .knowledge import corpus_problems, documents, front_matter
from .lakehouse import check_read_back, derive_tables

__all__ = [
    "CONTRACT_NAME", "TYPES", "Contract", "amount_due", "check_read_back", "client_receipts", "corpus_problems",
    "derive_tables", "documents", "format_decimal", "front_matter", "holder_problems", "insert_only",
    "money_from_outside", "parse_decimal", "pascal_case",
]
