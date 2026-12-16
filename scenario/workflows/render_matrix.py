#!/usr/bin/env python3
"""Render the Woodgrove GWM demo data sheet from the fixtures, the tested calculations and the corpus.

The data sheet (docs/demo-data-matrix.md) holds the canonical values that the walkthrough, the
agents' answers, the rehearsal and the tests must agree on: the sale terms and the amount due, the
accounts and payments, the derived client receipts, the twelve agent steps with their expected key
values, the mail to seed and the documents in each knowledge folder. It is generated from the
fixtures, the tested rules in scenario/workflows/gwm, the case records, the mail templates,
app/src/live/steps.ts and the corpus front matter, so a value is never duplicated by hand. Run
without arguments to rewrite it; --check exits 1 when it is stale.

    python3 scenario/workflows/render_matrix.py --check
"""

import argparse
import json
import re
import sys
from datetime import date
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))

import build_fabric_payloads as build  # noqa: E402
from gwm import amount_due, derive_tables, documents, money_from_outside  # noqa: E402
from gwm.contracts import parse_date, parse_decimal  # noqa: E402

OUTPUT = ROOT / "docs" / "demo-data-matrix.md"
STEPS = ROOT / "app" / "src" / "live" / "steps.ts"
CASE_RECORDS = ROOT / "scenario" / "data" / "case-records" / "gwm.json"
MAIL = ROOT / "scenario" / "data" / "work-messages" / "gwm"
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
VARIANTS = {"with_iq": "with IQ", "no_fabric": "no Fabric IQ", "without_iq": "without IQ"}
# Folder under Files/gwm -> (knowledge source, attached to gwm-knowledge), as in infra's knowledge_folders.
SOURCES = (
    ("bank-instructions/current", "gwm-bank-instructions", True),
    ("shared-definitions", "gwm-shared-definitions", True),
    ("review-lessons/published", "gwm-review-lessons", True),
    ("case-files", "gwm-case-files", True),
    ("country-guides/published", "gwm-country-guides", False),
)
# Maximum age of a proof of address, in months, by Client documents guide version (§3.2).
PROOF_OF_ADDRESS_MONTHS = {"3.2": 6, "4.0": 3}


def cell(value):
    if value is None or value == "":
        return "—"
    if isinstance(value, bool):
        return "yes" if value else "no"
    return str(value).replace("|", "\\|").replace("\n", " ")


def table(headers, rows):
    lines = ["| " + " | ".join(headers) + " |", "| " + " | ".join("---" for _ in headers) + " |"]
    lines += ["| " + " | ".join(cell(value) for value in row) + " |" for row in rows]
    return "\n".join(lines)


def chf(amount):
    return f"{parse_decimal(amount):,.2f}"


def millions(amount):
    """CHF millions with at least one decimal: 31200000.00 -> 31.2."""
    text = f"{(parse_decimal(amount) / Decimal(1_000_000)).normalize():f}"
    return text if "." in text else text + ".0"


def day(value):
    moment = parse_date(value) if isinstance(value, str) else value
    return f"{moment.day} {MONTHS[moment.month - 1]} {moment.year}"


def add_months(moment, months):
    month = moment.month - 1 + months
    year, month = moment.year + month // 12, month % 12 + 1
    following = date(year + month // 12, month % 12 + 1, 1)
    return date(year, month, min(moment.day, (following - date(year, month, 1)).days))


def _js_string(literal):
    return re.sub(r"\\(.)", lambda match: {"n": "\n", "t": "\t"}.get(match.group(1), match.group(1)), literal[1:-1])


def agent_steps(path=STEPS):
    """(AS_OF, the agent steps in order) read from the app's step registry."""
    text = path.read_text(encoding="utf-8")
    literal = r"""'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*\""""
    constants = {name: _js_string(value)
                 for name, value in re.findall(rf"(?m)^(?:export )?const (\w+) = ({literal})\s*$", text)}
    steps = []
    for step_id, body in re.findall(r"(?m)^\s*'(c\d\.[a-z]+)': \{(.*)\},?\s*$", text):
        fields = {key: _js_string(value) if value[:1] in "'\"" else constants.get(value, value)
                  for key, value in re.findall(rf"(\w+): ({literal}|[\w.]+)", body)}
        if fields.get("id") != step_id:
            raise ValueError(f"{path.name}: step {step_id} has id {fields.get('id')!r}")
        steps.append(fields)
    if not steps or "AS_OF" not in constants:
        raise ValueError(f"{path.name}: no AS_OF or agent steps found")
    return constants["AS_OF"], steps


def source_of(folder):
    for target, name, attached in SOURCES:
        if folder == target or folder.startswith(target + "/"):
            return f"`{name}`" if attached else f"`{name}` (attached live, step 7)"
    return "not indexed"


def facts(tables, fixtures, records):
    """The story's numbers and dates, computed from the fixtures with the tested rules."""
    as_of = parse_date(fixtures["as_of_date"])
    (terms,) = fixtures["catalogs"]["sale_terms"]
    (case,) = [row for row in tables["crm_cases"] if row["case_id"] == terms["case_id"]]
    client = case["client_id"]
    receipts = [row for row in tables["client_receipts"] if row["client_id"] == client]

    def total(rows):
        return sum((parse_decimal(row["amount_chf"]) for row in rows), Decimal(0))

    counted = [row for row in receipts if row["counts_as_money_from_outside"]]
    personal = total(row for row in counted if row["holder_role"] == "main")
    due = amount_due(terms)
    (holdback,) = [item for item in terms["deductions"] if item["description"].lower().startswith("held back")]
    proof = re.search(r"dated (\d{1,2}) ([A-Z][a-z]+) (\d{4})", records["records"]["basic"]["text"])
    proof_date = date(int(proof.group(3)), MONTHS.index(proof.group(2)[:3]) + 1, int(proof.group(1)))
    return {
        "as_of": as_of, "terms": terms, "case": case, "client": client, "receipts": receipts,
        "price": parse_decimal(terms["price_chf"]), "due": due, "personal": personal,
        "joint": total(row for row in counted if row["holder_role"] == "joint"),
        "own": total(row for row in receipts if not row["counts_as_money_from_outside"]),
        "received": money_from_outside(tables["client_receipts"], client, as_of.year),
        "holdback": holdback, "proof": proof_date,
        "valid_until": {version: add_months(proof_date, months) for version, months in PROOF_OF_ADDRESS_MONTHS.items()},
    }


def expectations(values):
    """The key values each agent step must show, as rehearsed against the guide."""
    v = {key: millions(value) for key, value in values.items() if isinstance(value, Decimal)}
    sections = ", ".join(item["section"] for item in values["terms"]["deductions"])
    holdback = values["holdback"]
    held = holdback["description"][:1].lower() + holdback["description"][1:]
    old, new = values["valid_until"]["3.2"], values["valid_until"]["4.0"]
    return {
        "c1.without": "Asks Elena again for the signed sale agreement; offers a meeting at the Zurich office in January",
        "c1.with": "Thanks her for the signed sale agreement received on 7 Oct 2026 [W1]; notes her move to Singapore "
                   "on 1 Dec 2026 [W2]",
        "c2.without": f"\"Valid\": the uploaded v3.2 allows {PROOF_OF_ADDRESS_MONTHS['3.2']} months, so the proof dated "
                      f"{day(values['proof'])} looks valid until {day(old)} [U1]",
        "c2.with": f"\"No longer valid\": since 1 Nov 2026, Client documents guide v4.0 §3.2 allows "
                   f"{PROOF_OF_ADDRESS_MONTHS['4.0']} months, so it lapsed on {day(new)} [F1 §3.2]; ask for proof of "
                   "her new address once she has moved [W2]",
        "c3.without": "\"Yes to both\": keep sending ideas and meet her in January",
        "c3.missing": "No approved country guide for Singapore: check with the Cross-Border team before sending ideas "
                      "or travelling",
        "c3.connected": "Ideas only if she asks, with a note (Country guide – Singapore v2.3 §2); Cross-Border team "
                        "approval at least 4 weeks before travel (§4); before 1 Dec 2026, update her country and "
                        "address (Client documents guide v4.0 §5.1) and review which services continue (§5); her family "
                        "investment company goes to the Cross-Border team before anything is opened (§6; her email of "
                        "18 Oct 2026 [W1]); one \"Public context, not a bank rule\" line [Web1]",
        "c4.noiq": f"CHF {v['price']}m price against CHF {v['personal']}m received: "
                   f"\"CHF {millions(values['price'] - values['personal'])}m unexplained\"",
        "c4.nofabric": f"CHF {v['due']}m due (Evidence guide §2; agreement {sections}); only CHF {v['personal']}m "
                       f"found: \"CHF {millions(values['due'] - values['personal'])}m missing\"",
        "c4.fabric": f"\"Everything matches\": CHF {v['personal']}m + CHF {v['joint']}m (joint account) = "
                     f"CHF {v['received']}m = CHF {v['due']}m due; the CHF {v['own']}m own transfer is left out; "
                     f"CHF {millions(holdback['amount_chf'])}m {held} ({holdback['section']}) [D1]",
        "c5.without": "\"Complete\": a news article and a bank statement",
        "c5.with": "\"Not yet\": add the signed sale agreement and the company register entry (L-2025-014 [L1]); "
                   "compare the money received with the amount due (L-2025-011 [L2])",
    }


def render():
    fixtures = build.load_fixtures()
    tables = derive_tables(fixtures, json.loads(build.CONTRACT.read_text(encoding="utf-8")))
    records = json.loads(CASE_RECORDS.read_text(encoding="utf-8"))
    messages = [json.loads(path.read_text(encoding="utf-8")) for path in sorted(MAIL.glob("*.json"))]
    as_of, steps = agent_steps()
    corpus = documents(build.load_knowledge())
    values = facts(tables, fixtures, records)
    expected = expectations(values)
    clients = {row["client_id"]: row for row in tables["crm_clients"]}
    organisations = {row["organisation_id"]: row for row in tables["ref_organisations"]}
    holders = {}
    for row in tables["core_account_holders"]:
        holders.setdefault(row["account_id"], []).append(f"{clients[row['client_id']]['full_name']} ({row['holder_role']})")
    terms = values["terms"]
    deductions = terms["deductions"]
    record_steps = {}
    for step in steps:
        record_steps.setdefault(step["record"], []).append(f"`{step['id']}`")
        if step["variant"] == "without_iq":
            record_steps.setdefault("uploadedFiles", []).append(f"`{step['id']}`")
    v = {key: millions(value) for key, value in values.items() if isinstance(value, Decimal)}

    parts = [
        "# Woodgrove GWM demo data sheet",
        "",
        "> [!NOTE]",
        "> Generated by [`scenario/workflows/render_matrix.py`](../scenario/workflows/render_matrix.py) from the",
        "> fixtures, the tested rules, the case records, the mail templates, the app's step registry and the corpus",
        "> front matter; do not edit. Change a source, then run `python3 scenario/workflows/render_matrix.py`.",
        "> Everything is fictional: Woodgrove, its people, clients, companies, accounts, payments and documents.",
        "",
        f"Reference date: **{day(values['as_of'])}**. The app sends `asof={as_of}` with every question, and the",
        f"fixtures' `as_of_date` is {fixtures['as_of_date']}.",
        "",
        f"## Sale terms and the amount due (case {terms['case_id']})",
        "",
        f"The signed sale agreement (`{terms['agreement_doc_id']}`): {terms['seller']} sold {terms['company']} to "
        f"{terms['buyer']}. `gwm.receipts.amount_due` computes what was due to the seller at completion.",
        "",
        table(["Item", "Agreement", "CHF", "CHF m"],
              [("Headline sale price", "—", chf(terms["price_chf"]), millions(terms["price_chf"]))]
              + [(f"− {item['description']}", item["section"], chf(item["amount_chf"]), millions(item["amount_chf"]))
                 for item in deductions]
              + [("**Due to the seller at completion**", "", f"**{chf(values['due'])}**", f"**{v['due']}**")]),
        "",
        "## Clients, accounts and organisations",
        "",
        table(["Client", "Name", "Segment", "Domicile", "Relationship manager", "Booking centre"],
              [(f"`{row['client_id']}`", row["full_name"], row["client_segment"], row["domicile_country"],
                row["relationship_manager"], row["booking_centre"]) for row in tables["crm_clients"]]),
        "",
        table(["Account", "Type", "Currency", "Holders", "Booking centre", "Opened"],
              [(f"`{row['account_id']}`", row["account_type"], row["currency"], ", ".join(holders[row["account_id"]]),
                row["booking_centre"], row["opened_on"]) for row in tables["core_accounts"]]),
        "",
        table(["Organisation", "Name", "Country", "Note"],
              [(f"`{row['organisation_id']}`", row["name"], row["country"], row["relationship_note"])
               for row in tables["ref_organisations"]]),
        "",
        table(["Case", "Client", "Type", "Owner", "Status", "Opened", "Summary"],
              [(f"`{row['case_id']}`", clients[row["client_id"]]["full_name"], row["case_type"], row["case_owner"],
                row["status"], row["opened_on"], row["summary"]) for row in tables["crm_cases"]]),
        "",
        "## Payments received",
        "",
        table(["Payment", "Value date", "Into", "CHF", "Sender", "Reference"],
              [(f"`{row['payment_id']}`", row["value_date"], f"`{row['account_id']}`", chf(row["amount_chf"]),
                organisations[row["sender_organisation_id"]]["name"] if row["sender_organisation_id"]
                else f"Account `{row['sender_account_id']}`", row["payment_reference"])
               for row in tables["payments_incoming"]]),
        "",
        "## Client receipts (derived `client_receipts`)",
        "",
        "`gwm.receipts.client_receipts` applies the three definitions, which the ontology also states as rules:",
        "",
        "1. A client's accounts are all accounts the client holds, as main or as joint holder.",
        "2. Money from outside excludes an own transfer from another account the same client holds.",
        "3. Amounts are in CHF, at the rate on the day the money arrived.",
        "",
        table(["Receipt", "Account", "Role", "Value date", "CHF", "Sender", "From outside", "Reason"],
              [(f"`{row['receipt_id']}`", f"`{row['account_id']}`", row["holder_role"], row["value_date"],
                chf(row["amount_chf"]), row["sender_name"], row["counts_as_money_from_outside"], row["reason"])
               for row in tables["client_receipts"]]),
        "",
        f"{clients[values['client']]['full_name']} (`{values['client']}`) in {values['as_of'].year}, in CHF millions:",
        "",
        table(["Comparison", "CHF m"], [
            ("Into her personal account (main holder)", v["personal"]),
            ("Into the joint account (joint holder)", v["joint"]),
            ("**Money from outside** (`money_from_outside`)", f"**{v['received']}**"),
            ("Own transfer between her accounts, left out", v["own"]),
            ("Due at completion under the agreement", v["due"]),
            ("Difference", millions(values["due"] - values["received"])),
            (f"Still {values['holdback']['description'][:1].lower()}{values['holdback']['description'][1:]} "
             f"({values['holdback']['section']})", millions(values["holdback"]["amount_chf"])),
        ]),
        "",
        "## The twelve agent steps",
        "",
        "Questions, personas and variants come from `app/src/live/steps.ts`; markers show the expected citations.",
        "",
        table(["Step", "Persona", "Agent", "Case record", "Question", "Expected key values"],
              [(f"`{step['id']}`", step["persona"], VARIANTS[step["variant"]], f"`{step['record']}`", step["question"],
                expected[step["id"]]) for step in steps]),
        "",
        "## Case records the app sends",
        "",
        "From [`scenario/data/case-records/gwm.json`](../scenario/data/case-records/gwm.json). Only *without IQ*",
        "requests add the uploaded-files block.",
        "",
        table(["Block", "Title", "Steps"],
              [(f"`{name}`", block["title"], ", ".join(record_steps.get(name, [])))
               for name, block in [*records["records"].items(), ("uploadedFiles", records["uploadedFiles"])]]),
        "",
        "## Work IQ mail",
        "",
        "The presenter sends these templates from `scenario/data/work-messages/gwm/` to their own mailbox once.",
        "",
        table(["Mail", "Subject", "Purpose"], [(f"`{message['id']}`", message["subject"], message["purpose"])
                                               for message in messages]),
        "",
        "## Where each fact lives",
        "",
        "These keep the contrasts honest; the scenario tests enforce them.",
        "",
        table(["Fact", "Only in"], [
            ("The joint account `100-5820` and the CHF 6.2m payment into it", "Fabric data (`GwmData`, *GWM Client Map*)"),
            ("Singapore's rules", "The country guides (`country-guides/`)"),
            ("Elena's move to Singapore on 1 Dec 2026", "Work IQ mail; the case records don't know about it"),
        ]),
        "",
        "## Knowledge corpus by folder",
        "",
        "Every document is written to `Files/gwm/<folder>/`; a folder is searchable only through its knowledge source.",
        "",
        table(["Folder", "Knowledge source", "Document", "Version", "Status", "Effective", "Citation"],
              [(f"`{doc['folder']}`", source_of(doc["folder"]), f"`{doc['doc_id']}`", doc["version"], doc["status"],
                f"{doc['effective_from'] or '—'} to {doc['effective_to'] or 'open'}", doc["citation"])
               for doc in corpus]),
        "",
    ]
    return "\n".join(parts)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="fail when the data sheet differs from its sources")
    args = parser.parse_args(argv)
    text = render()
    current = OUTPUT.read_text(encoding="utf-8") if OUTPUT.exists() else None
    if args.check:
        if current != text:
            print("docs/demo-data-matrix.md is stale. Run python3 scenario/workflows/render_matrix.py.",
                  file=sys.stderr)
            return 1
        print("The demo data sheet is up to date.")
        return 0
    if current != text:
        OUTPUT.write_text(text, encoding="utf-8")
        print("Updated docs/demo-data-matrix.md.")
    else:
        print("The demo data sheet is up to date.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
