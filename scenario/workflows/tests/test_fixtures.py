import json
import re
import unittest

from _support import CASE_RECORDS, DATA, FIXTURES, KNOWLEDGE, MAIL, ROOT, by_key, contract, fixtures, read

from gwm import holder_problems

# Real-world identifiers that must never appear in fictional fixtures, case records, documents or mail.
PII_PATTERNS = {
    "email address": re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"),
    "phone number": re.compile(r"(?<![\w-])(?:\+\d{1,3}[\s-]?)?(?:0\d{4}|\(0\d{3,4}\))[\s-]?\d{3}[\s-]?\d{3,4}(?![\w-])"),
    "IBAN": re.compile(r"\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}\b"),
    "card number": re.compile(r"\b\d{4}[ -]\d{4}[ -]\d{4}[ -]\d{4}\b"),
    "passport-like number": re.compile(r"(?<![\d.-])\d{9}(?![\d.-])"),
}
# The joint account and the payment into it live only in Fabric data (scenario/README.md, "Leak rules").
JOINT_ACCOUNT = re.compile(r"100-5820|\bjoint\b|6[.,]2 ?m\b|6[ ,']?200[ ,']?000|CHF 6\.2", re.IGNORECASE)
ELENAS_MOVE = re.compile(r"Singapore|\bmov(?:e|es|ed|ing)\b|1 Dec", re.IGNORECASE)


class FixtureTests(unittest.TestCase):
    def setUp(self):
        self.contract = contract()
        self.fixtures = fixtures()
        self.tables = self.fixtures["tables"]

    def test_every_baseline_table_and_the_sale_terms_catalog_have_one_fixture(self):
        self.assertEqual(sorted(self.tables), sorted(self.contract.names(("baseline",))))
        self.assertEqual(sorted(self.fixtures["catalogs"]), ["sale_terms"])
        self.assertEqual(sorted(path.stem for path in FIXTURES.glob("*.json")),
                         sorted([*self.contract.names(("baseline",)), "sale_terms"]))

    def test_fixtures_conform_to_the_contract(self):
        self.assertEqual(self.contract.dataset_problems(self.tables), [])
        self.assertEqual(holder_problems(self.tables), [])

    def test_fixtures_share_the_reference_date_contract_and_marker(self):
        self.assertEqual(self.fixtures["as_of_date"], "2026-11-11")
        for path in sorted(FIXTURES.glob("*.json")):
            document = read(path)
            self.assertEqual(document["as_of_date"], "2026-11-11", path.name)
            self.assertEqual(document["contract"], "coiq.gwm-tables.v1", path.name)
            self.assertIn("SYNTHETIC DEMO DATA", document["marker"], path.name)
            self.assertEqual(path.stem, document.get("table", document.get("catalog")), path.name)

    def test_clients_cases_and_organisations_are_the_canonical_ones(self):
        clients = by_key(self.tables["crm_clients"], "client_id")
        self.assertEqual({key: (row["full_name"], row["domicile_country"], row["relationship_manager"], row["booking_centre"])
                          for key, row in clients.items()}, {
            "CL-1001": ("Elena Fischer", "Switzerland", "Marco Brunner", "Zurich"),
            "CL-1002": ("Thomas Fischer", "Switzerland", "Marco Brunner", "Zurich"),
            "CL-2001": ("Raymond Lim", "Singapore", "Daniel Tan", "Singapore")})
        self.assertEqual({row["client_segment"] for row in clients.values()}, {"Private client"})
        cases = by_key(self.tables["crm_cases"], "case_id")
        self.assertEqual({key: (row["client_id"], row["case_type"], row["case_owner"], row["status"], row["opened_on"])
                          for key, row in cases.items()}, {
            "24-117": ("CL-1001", "source_of_wealth", "Sofia Keller", "in_preparation", "2026-10-01"),
            "26-031": ("CL-2001", "annual_review", "Daniel Tan", "in_preparation", "2026-10-26")})
        organisations = by_key(self.tables["ref_organisations"], "organisation_id")
        self.assertEqual({key: (row["name"], row["country"]) for key, row in organisations.items()}, {
            "ORG-CONTOSO": ("Contoso Industrial Group", "Switzerland"),
            "ORG-FABRIKAM": ("Fabrikam Robotics AG", "Switzerland"),
            "ORG-NORTHWIND": ("Northwind Logistics", "Singapore")})

    def test_accounts_holders_and_payments_are_the_canonical_ones(self):
        accounts = by_key(self.tables["core_accounts"], "account_id")
        self.assertEqual({key: (row["account_type"], row["currency"], row["main_holder_client_id"], row["booking_centre"],
                                row["opened_on"]) for key, row in accounts.items()}, {
            "100-4471": ("personal", "CHF", "CL-1001", "Zurich", "2015-06-01"),
            "100-5820": ("joint", "CHF", "CL-1002", "Zurich", "2018-03-12")})
        self.assertEqual([(row["account_id"], row["client_id"], row["holder_role"])
                          for row in self.tables["core_account_holders"]],
                         [("100-4471", "CL-1001", "main"), ("100-5820", "CL-1002", "main"), ("100-5820", "CL-1001", "joint")])
        self.assertEqual([(row["payment_id"], row["account_id"], row["value_date"], row["amount_chf"], row["sender_type"],
                           row["sender_organisation_id"], row["sender_account_id"])
                          for row in self.tables["payments_incoming"]], [
            ("PAY-0328-01", "100-4471", "2026-03-28", "25000000.00", "organisation", "ORG-CONTOSO", None),
            ("PAY-0328-02", "100-5820", "2026-03-28", "6200000.00", "organisation", "ORG-CONTOSO", None),
            ("PAY-0415-01", "100-5820", "2026-04-15", "2000000.00", "own_account", None, "100-4471")])
        self.assertEqual([row["payment_reference"] for row in self.tables["payments_incoming"]], [
            "Fabrikam Robotics AG share sale – completion payment",
            "Fabrikam Robotics AG share sale – completion payment",
            "Transfer from own account 100-4471"])

    def test_the_sale_terms_belong_to_case_24_117(self):
        (terms,) = self.fixtures["catalogs"]["sale_terms"]
        case = by_key(self.tables["crm_cases"], "case_id")[terms["case_id"]]
        clients = by_key(self.tables["crm_clients"], "client_id")
        names = {row["name"] for row in self.tables["ref_organisations"]}
        self.assertEqual((terms["case_id"], terms["seller"], terms["price_chf"]), ("24-117", "Elena Fischer", "48000000.00"))
        self.assertEqual(clients[case["client_id"]]["full_name"], terms["seller"])
        self.assertIn(terms["buyer"], names)
        self.assertIn(terms["company"], names)
        self.assertEqual([(item["section"], item["description"], item["amount_chf"]) for item in terms["deductions"]], [
            ("§2.5", "Fees", "2300000.00"), ("§3.4", "Company debt repaid", "3800000.00"),
            ("§3.6", "Held back until March 2027", "4800000.00"), ("§4.1", "Staff bonus pool", "5900000.00")])

    def test_holder_problems_find_accounts_and_holders_that_disagree(self):
        tables = fixtures()["tables"]
        tables["core_account_holders"] = [
            {"account_id": "100-4471", "client_id": "CL-1001", "holder_role": "main"},
            {"account_id": "100-4471", "client_id": "CL-1002", "holder_role": "joint"},
            {"account_id": "100-5820", "client_id": "CL-1001", "holder_role": "main"}]
        self.assertEqual(holder_problems(tables), [
            "core_account_holders[100-4471]: a personal account has no joint holders, found ['CL-1002']",
            "core_account_holders[100-5820]: the main holder must be CL-1002 alone, found ['CL-1001']",
            "core_account_holders[100-5820]: a joint account needs a joint holder"])

    def test_no_real_world_identifiers_in_scenario_data_documents_or_mail(self):
        paths = sorted(DATA.rglob("*.json")) + sorted(KNOWLEDGE.rglob("*.md"))
        self.assertIn(CASE_RECORDS, paths)
        for path in paths:
            text = path.read_text(encoding="utf-8")
            for label, pattern in PII_PATTERNS.items():
                self.assertIsNone(pattern.search(text), f"{path.relative_to(ROOT)} contains a {label}")


class CaseRecordTests(unittest.TestCase):
    def setUp(self):
        self.records = read(CASE_RECORDS)

    def test_the_blocks_have_the_app_shape(self):
        self.assertEqual(self.records["asOf"], fixtures()["as_of_date"])
        self.assertEqual(sorted(self.records["records"]), ["basic", "full", "raymond"])
        for block in [*self.records["records"].values(), self.records["uploadedFiles"]]:
            self.assertEqual(sorted(block), ["text", "title"])
            self.assertTrue(block["title"].strip() and block["text"].strip())
        self.assertTrue(all(block["title"].startswith("Case records (demo)") for block in self.records["records"].values()))
        self.assertEqual(self.records["uploadedFiles"]["title"], "Files uploaded to this agent")

    def test_the_records_agree_with_the_fixtures(self):
        tables = fixtures()["tables"]
        basic, full, raymond = (self.records["records"][name]["text"] for name in ("basic", "full", "raymond"))
        self.assertIn("Elena Fischer (ClientId CL-1001)", basic)
        self.assertIn("dated 12 May 2026", basic)
        self.assertIn("Case 24-117", full)
        payment = by_key(tables["payments_incoming"], "payment_id")["PAY-0328-01"]
        self.assertEqual((payment["amount_chf"], payment["account_id"]), ("25000000.00", "100-4471"))
        self.assertIn("CHF 25.0m into personal account 100-4471 on 28 Mar 2026", full)
        self.assertIn("CHF 48.0m", full)
        self.assertIn("Raymond Lim (ClientId CL-2001)", raymond)
        self.assertIn("Case 26-031", raymond)

    def test_the_uploaded_copy_is_the_old_six_month_guide(self):
        uploaded = self.records["uploadedFiles"]["text"]
        self.assertIn("Version 3.2", uploaded)
        self.assertIn("no more than 6 months old", uploaded)
        self.assertNotIn("3 months", uploaded)

    def test_the_records_obey_the_leak_rules(self):
        blocks = {**self.records["records"], "uploadedFiles": self.records["uploadedFiles"]}
        for name, block in blocks.items():
            text = block["title"] + "\n" + block["text"]
            self.assertIsNone(JOINT_ACCOUNT.search(text), f"{name} mentions the joint account or its payment")
            if name != "raymond":
                self.assertIsNone(ELENAS_MOVE.search(text), f"{name} knows about Elena's move or Singapore")


class WorkMailTests(unittest.TestCase):
    def setUp(self):
        self.messages = {path.stem: json.loads(path.read_text(encoding="utf-8")) for path in sorted(MAIL.glob("*.json"))}

    def test_three_synthetic_templates_in_the_mail_format(self):
        self.assertEqual(sorted(self.messages), ["01-agreement-received", "02-call-recap", "03-family-company-forward"])
        for name, message in self.messages.items():
            self.assertLessEqual({"id", "purpose", "sender_role", "recipient_role", "subject", "body"}, set(message), name)
            self.assertLessEqual(set(message), {"id", "purpose", "sender_role", "recipient_role", "subject", "body",
                                                "attachment"}, name)
            self.assertTrue(message["body"].startswith(
                "SYNTHETIC DEMO DATA — fictional message for the Woodgrove GWM demonstration."), name)
        self.assertEqual(len({message["id"] for message in self.messages.values()}), 3)

    def test_each_mail_carries_its_fact(self):
        agreement, recap, forward = (self.messages[name] for name in sorted(self.messages))
        self.assertEqual(agreement["subject"], "[GWM demo] Signed sale agreement received – Elena Fischer")
        self.assertIn("7 October 2026", agreement["body"])
        self.assertIn("Fabrikam_Sale_Agreement_signed.pdf", agreement["body"])
        self.assertIn("24-117", agreement["body"])
        self.assertEqual(recap["subject"], "[GWM demo] Recap: review call with Elena Fischer – 14 October 2026")
        self.assertIn("Singapore on 1 December 2026", recap["body"])
        self.assertIn("Zurich team", recap["body"])
        self.assertEqual(forward["subject"], "FW: [GWM demo] Family investment company in Singapore")
        self.assertIn("From: Elena Fischer · Sent: 18 October 2026", forward["body"])
        self.assertIn("family investment company in Singapore", forward["body"])

    def test_no_mail_mentions_the_joint_account_or_its_payment(self):
        for name, message in self.messages.items():
            self.assertIsNone(JOINT_ACCOUNT.search(json.dumps(message, ensure_ascii=False)), name)


if __name__ == "__main__":
    unittest.main()
