import re
import unittest
from datetime import date
from decimal import Decimal

from _support import ROOT, contract, contract_document, fixtures, read

from gwm import check_read_back, client_receipts, derive_tables, pascal_case

ENTITIES = {"Client", "Case", "Account", "Payment", "Organisation", "ClientReceipt"}


def read_back(tables):
    """Tables as a notebook might read them: Spark's Python types, not contract strings."""
    terms = contract()
    return {name: [dict(zip(terms.column_names(name), values)) for values in terms.spark_rows(name, rows)]
            for name, rows in tables.items()}


class DeriveTablesTests(unittest.TestCase):
    def setUp(self):
        self.tables = derive_tables(fixtures(), contract_document())

    def test_all_seven_tables_in_contract_order_and_form(self):
        self.assertEqual(list(self.tables), contract().names())
        self.assertEqual({name: len(rows) for name, rows in self.tables.items()}, {
            "crm_clients": 3, "crm_cases": 2, "core_accounts": 2, "core_account_holders": 3, "payments_incoming": 3,
            "ref_organisations": 3, "client_receipts": 5})
        self.assertEqual(contract().dataset_problems(self.tables), [])
        for name, rows in self.tables.items():
            for row in rows:
                self.assertEqual(list(row), contract().column_names(name), name)
        self.assertEqual(self.tables["client_receipts"], client_receipts(self.tables))

    def test_dates_are_iso_strings_decimals_strings_and_booleans_bool(self):
        receipt = self.tables["client_receipts"][0]
        self.assertEqual((receipt["value_date"], receipt["amount_chf"]), ("2026-03-28", "25000000.00"))
        self.assertIs(receipt["counts_as_money_from_outside"], True)
        self.assertIsNone(self.tables["payments_incoming"][0]["sender_account_id"])

    def test_derivation_is_deterministic_and_accepts_a_contract_object(self):
        self.assertEqual(derive_tables(fixtures(), contract()), self.tables)

    def test_fixtures_must_hold_exactly_the_baseline_tables(self):
        missing = fixtures()
        del missing["tables"]["ref_organisations"]
        with self.assertRaisesRegex(ValueError, r"missing \['ref_organisations'\]"):
            derive_tables(missing, contract_document())
        extra = fixtures()
        extra["tables"]["client_receipts"] = []
        with self.assertRaisesRegex(ValueError, r"unknown \['client_receipts'\]"):
            derive_tables(extra, contract_document())

    def test_invalid_fixtures_are_refused(self):
        broken = fixtures()
        broken["tables"]["payments_incoming"][0]["amount_chf"] = 25000000
        with self.assertRaisesRegex(ValueError, "violate the contract.*amount_chf"):
            derive_tables(broken, contract_document())
        orphan = fixtures()
        orphan["tables"]["core_account_holders"].pop()
        with self.assertRaisesRegex(ValueError, "a joint account needs a joint holder"):
            derive_tables(orphan, contract_document())
        with self.assertRaisesRegex(ValueError, "not an ISO date"):
            derive_tables(dict(fixtures(), as_of_date="11 Nov 2026"), contract_document())

    def test_an_inconsistent_contract_is_refused(self):
        document = contract_document()
        document["tables"][-1]["kind"] = "baseline"
        with self.assertRaisesRegex(ValueError, "table contract is inconsistent"):
            derive_tables(fixtures(), document)


class ReadBackTests(unittest.TestCase):
    def setUp(self):
        self.expected = derive_tables(fixtures(), contract_document())

    def check(self, actual):
        return check_read_back(contract_document(), self.expected, actual)

    def test_matching_tables_have_no_problems_in_contract_or_spark_form(self):
        self.assertEqual(self.check(self.expected), [])
        spark = read_back(self.expected)
        self.assertIsInstance(spark["client_receipts"][0]["amount_chf"], Decimal)
        self.assertIsInstance(spark["client_receipts"][0]["value_date"], date)
        self.assertEqual(self.check(spark), [])

    def test_a_missing_table_is_a_problem_not_an_error(self):
        actual = {name: rows for name, rows in self.expected.items() if name != "client_receipts"}
        self.assertEqual(self.check(actual), ["client_receipts: table is missing"])
        self.assertEqual(self.check({}), [f"{name}: table is missing" for name in self.expected])

    def test_changed_missing_and_extra_rows_are_reported_by_key(self):
        actual = read_back(self.expected)
        actual["payments_incoming"][1]["amount_chf"] = Decimal("6000000.00")
        actual["client_receipts"][2]["counts_as_money_from_outside"] = True
        del actual["crm_cases"][1]
        actual["core_account_holders"].append({"account_id": "100-4471", "client_id": "CL-1002", "holder_role": "joint"})
        self.assertEqual(self.check(actual), [
            "crm_cases[26-031]: the expected row is missing",
            "core_account_holders[100-4471, CL-1002]: not an expected row",
            "payments_incoming[PAY-0328-02]: differs from the expected row in amount_chf",
            "client_receipts[CL-1001:PAY-0415-01]: differs from the expected row in counts_as_money_from_outside"])

    def test_types_are_normalized_but_not_confused(self):
        actual = read_back(self.expected)
        actual["client_receipts"][0]["amount_chf"] = "25000000"
        actual["client_receipts"][1]["counts_as_money_from_outside"] = 1
        self.assertEqual(self.check(actual), [
            "client_receipts[CL-1001:PAY-0328-02]: differs from the expected row in counts_as_money_from_outside"])

    def test_unreadable_values_foreign_columns_and_tables_are_reported(self):
        actual = read_back(self.expected)
        actual["payments_incoming"][0]["amount_chf"] = "25m"
        actual["crm_clients"][0]["email"] = None
        actual["notes"] = []
        problems = self.check(actual)
        self.assertEqual(problems[0], "notes: table is not in the contract")
        self.assertIn("crm_clients: read-back columns outside the contract: ['email']", problems)
        self.assertIn("payments_incoming[PAY-0328-01].amount_chf: cannot read the read-back value (not a decimal: '25m')",
                      problems)
        self.assertIn("payments_incoming[PAY-0328-01]: differs from the expected row in amount_chf", problems)

    def test_duplicate_read_back_keys_are_reported(self):
        actual = read_back(self.expected)
        actual["crm_clients"].append(dict(actual["crm_clients"][0]))
        self.assertEqual(self.check(actual), ["crm_clients[CL-1001]: duplicate key in the read-back rows"])


class FabricQuestionTests(unittest.TestCase):
    """The runner's Fabric IQ readiness question (scenario/evals) against the rows SeedGwm writes."""

    def test_expected_facts_are_values_of_their_derived_rows_and_properties_exist(self):
        document = read(ROOT / "scenario" / "evals" / "fabric-ontology.v1.json")
        self.assertEqual(document["as_of_date"], fixtures()["as_of_date"])
        tables = derive_tables(fixtures(), contract_document())
        terms = contract()
        properties = {pascal_case(column) for name in terms.names() for column in terms.column_names(name)}
        for question in document["questions"]:
            values = set()
            for source in question["sources"]:
                rows = [row for row in tables[source["table"]]
                        if all(row[column] == value for column, value in source.get("where", {}).items())]
                self.assertTrue(rows, f"{question['id']}: no {source['table']} rows")
                values |= {str(row[column]) for row in rows for column in source["columns"]}
            self.assertLessEqual(set(question["expect"]), values, question["id"])
            named = set(re.findall(r"\b[A-Z][a-z]+(?:[A-Z][a-z]+)+\b", question["question"])) - ENTITIES - {"GwmClientMap"}
            self.assertLessEqual(named, properties, question["id"])


if __name__ == "__main__":
    unittest.main()
