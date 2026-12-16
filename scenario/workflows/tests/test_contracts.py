import copy
import unittest
from datetime import date, datetime, timezone
from decimal import Decimal

from _support import contract, contract_document, fixtures

from gwm import insert_only, pascal_case
from gwm.contracts import CONTRACT_NAME, TYPES, Contract, format_decimal, parse_decimal

TABLES = ["crm_clients", "crm_cases", "core_accounts", "core_account_holders", "payments_incoming", "ref_organisations",
          "client_receipts"]


class TableContractTests(unittest.TestCase):
    def setUp(self):
        self.contract = contract()

    def test_the_contract_is_self_consistent(self):
        self.assertEqual(self.contract.problems(), [])

    def test_it_is_the_gwm_v1_contract_for_the_gwm_data_lakehouse(self):
        self.assertEqual(CONTRACT_NAME, "coiq.gwm-tables.v1")
        self.assertEqual((self.contract.document["lakehouse"], self.contract.document["schema"]), ("GwmData", "dbo"))
        with self.assertRaisesRegex(ValueError, "expected contract coiq.gwm-tables.v1"):
            Contract(dict(contract_document(), contract="coiq.gwm-tables.v0"))
        self.assertIs(Contract(self.contract).document, self.contract.document)

    def test_six_baseline_tables_and_the_derived_client_receipts(self):
        self.assertEqual(self.contract.names(), TABLES)
        self.assertEqual(self.contract.names(("derived",)), ["client_receipts"])

    def test_columns_and_keys_follow_the_data_model(self):
        columns = {name: self.contract.column_names(name) for name in TABLES}
        self.assertEqual(columns, {
            "crm_clients": ["client_id", "full_name", "client_segment", "domicile_country", "relationship_manager",
                            "booking_centre"],
            "crm_cases": ["case_id", "client_id", "case_type", "case_owner", "status", "opened_on", "summary"],
            "core_accounts": ["account_id", "account_type", "currency", "main_holder_client_id", "booking_centre",
                              "opened_on"],
            "core_account_holders": ["account_id", "client_id", "holder_role"],
            "payments_incoming": ["payment_id", "account_id", "value_date", "amount_chf", "sender_type",
                                  "sender_organisation_id", "sender_account_id", "payment_reference"],
            "ref_organisations": ["organisation_id", "name", "country", "relationship_note"],
            "client_receipts": ["receipt_id", "client_id", "account_id", "holder_role", "payment_id", "value_date",
                                "amount_chf", "sender_name", "counts_as_money_from_outside", "reason"],
        })
        self.assertEqual({name: self.contract.key(name) for name in TABLES}, {
            "crm_clients": "client_id", "crm_cases": "case_id", "core_accounts": "account_id",
            "core_account_holders": ("account_id", "client_id"), "payments_incoming": "payment_id",
            "ref_organisations": "organisation_id", "client_receipts": "receipt_id"})
        nullable = [f"{name}.{column['name']}" for name in TABLES for column in self.contract.columns(name)
                    if column.get("nullable")]
        self.assertEqual(nullable, ["payments_incoming.sender_organisation_id", "payments_incoming.sender_account_id"])

    def test_enumerations_follow_the_data_model(self):
        enums = {f"{name}.{column['name']}": column["enum"] for name in TABLES for column in self.contract.columns(name)
                 if "enum" in column}
        self.assertEqual(enums, {
            "crm_cases.case_type": ["source_of_wealth", "annual_review"],
            "crm_cases.status": ["in_preparation"],
            "core_accounts.account_type": ["personal", "joint"],
            "core_account_holders.holder_role": ["main", "joint"],
            "payments_incoming.sender_type": ["organisation", "own_account"],
            "client_receipts.holder_role": ["main", "joint"],
        })

    def test_references_are_the_foreign_keys_the_ontology_relates(self):
        references = {f"{name}.{column['name']}": column["references"] for name in TABLES
                      for column in self.contract.columns(name) if column.get("references")}
        self.assertEqual(references, {
            "crm_cases.client_id": "crm_clients.client_id",
            "core_accounts.main_holder_client_id": "crm_clients.client_id",
            "core_account_holders.account_id": "core_accounts.account_id",
            "core_account_holders.client_id": "crm_clients.client_id",
            "payments_incoming.account_id": "core_accounts.account_id",
            "payments_incoming.sender_organisation_id": "ref_organisations.organisation_id",
            "payments_incoming.sender_account_id": "core_accounts.account_id",
            "client_receipts.client_id": "crm_clients.client_id",
            "client_receipts.account_id": "core_accounts.account_id",
            "client_receipts.payment_id": "payments_incoming.payment_id",
        })

    def test_spark_ddl_uses_decimal_18_2_for_amounts(self):
        self.assertEqual(
            self.contract.spark_ddl("payments_incoming"),
            "payment_id STRING, account_id STRING, value_date DATE, amount_chf DECIMAL(18,2), sender_type STRING, "
            "sender_organisation_id STRING, sender_account_id STRING, payment_reference STRING")
        self.assertIn("counts_as_money_from_outside BOOLEAN", self.contract.spark_ddl("client_receipts"))

    def test_ontology_types_have_no_decimal_and_properties_are_pascal_case(self):
        self.assertEqual({kind: TYPES[kind][1] for kind in TYPES}, {
            "string": "string", "integer": "int64", "double": "double", "decimal": "double", "boolean": "boolean",
            "date": "dateTime", "timestamp": "dateTime"})
        self.assertEqual(dict(self.contract.tmdl_columns("client_receipts"))["amount_chf"], "double")
        self.assertEqual([pascal_case(name) for name in ("client_id", "amount_chf", "counts_as_money_from_outside")],
                         ["ClientId", "AmountChf", "CountsAsMoneyFromOutside"])

    def test_a_composite_key_merges_on_every_key_column(self):
        self.assertEqual(self.contract.key_columns("crm_clients"), ("client_id",))
        self.assertEqual(self.contract.merge_condition("payments_incoming"), "target.payment_id = source.payment_id")
        self.assertEqual(self.contract.merge_condition("core_account_holders"),
                         "target.account_id = source.account_id AND target.client_id = source.client_id")

    def test_contract_problems_are_reported(self):
        document = contract_document()
        payments = next(table for table in document["tables"] if table["name"] == "payments_incoming")
        payments["columns"][0]["precision"] = 10
        payments["columns"][3]["scale"] = 40
        payments["columns"][1]["references"] = "core_account_holders.account_id"
        payments["columns"].append({"name": "note", "type": "money"})
        holders = next(table for table in document["tables"] if table["name"] == "core_account_holders")
        holders["key"] = ["account_id", "nobody"]
        problems = "\n".join(Contract(document).problems())
        for expected in ("payments_incoming.payment_id: only decimal columns have a precision and scale",
                         "payments_incoming.amount_chf: precision and scale need 0 <= scale <= precision <= 38",
                         "payments_incoming.account_id: reference 'core_account_holders.account_id' is not a single-column",
                         "payments_incoming.note: unknown type 'money'",
                         "core_account_holders: key 'nobody' is not a column"):
            self.assertIn(expected, problems)


class RowValidationTests(unittest.TestCase):
    def setUp(self):
        self.contract = contract()
        self.tables = fixtures()["tables"]

    def test_each_kind_of_violation_is_reported(self):
        payment = self.tables["payments_incoming"][0]
        rows = [
            dict(payment, invented=1, amount_chf="25000000.0", sender_type="cheque"),
            dict(payment, payment_id="PAY-1", account_id=None, amount_chf="-1.00", sender_organisation_id=None,
                 value_date="28.03.2026"),
            dict(payment, sender_account_id="100-4471"),
        ]
        problems = "\n".join(self.contract.row_problems("payments_incoming", rows))
        for expected in ("unknown column 'invented'", "'25000000.0' is not a decimal(18,2) string",
                         "'cheque' is not one of", "'PAY-1' does not match", "account_id: required", "below 0",
                         "'28.03.2026' is not date",
                         "sender_organisation_id: must be present only when sender_type is 'organisation'",
                         "sender_account_id: must be present only when sender_type is 'own_account'",
                         "payments_incoming[PAY-0328-01]: duplicate key"):
            self.assertIn(expected, problems)

    def test_decimals_are_strings_with_two_decimals_and_at_most_18_digits(self):
        column = self.contract.column("payments_incoming", "amount_chf")
        rows = [dict(self.tables["payments_incoming"][0], payment_id=f"PAY-0000-{index:02d}", amount_chf=value)
                for index, value in enumerate(["0.00", "9999999999999999.99", "10000000000000000.00", 25000000.0,
                                               Decimal("25000000.00"), "25,000,000.00"])]
        problems = self.contract.row_problems("payments_incoming", rows)
        self.assertEqual([problem.split(": ", 1)[0] for problem in problems],
                         [f"payments_incoming[PAY-0000-{index:02d}].amount_chf" for index in (2, 3, 4, 5)])
        self.assertEqual(column["precision"], 18)

    def test_a_composite_key_must_be_unique_as_a_pair(self):
        holders = self.tables["core_account_holders"]
        self.assertEqual(self.contract.row_problems("core_account_holders", holders), [])
        self.assertEqual(self.contract.row_problems("core_account_holders", holders + [dict(holders[2], holder_role="main")]),
                         ["core_account_holders[100-5820, CL-1001]: duplicate key"])

    def test_references_must_resolve_within_the_dataset(self):
        tables = copy.deepcopy(self.tables)
        tables["core_account_holders"].append({"account_id": "100-9999", "client_id": "CL-1002", "holder_role": "joint"})
        tables["payments_incoming"][2]["sender_account_id"] = "100-0000"
        self.assertEqual(self.contract.dataset_problems(tables), [
            "core_account_holders[100-9999, CL-1002].account_id: unknown core_accounts.account_id '100-9999'",
            "payments_incoming[PAY-0415-01].sender_account_id: unknown core_accounts.account_id '100-0000'"])

    def test_spark_rows_and_read_back_round_trip(self):
        rows = self.tables["payments_incoming"]
        spark = self.contract.spark_rows("payments_incoming", rows)
        values = dict(zip(self.contract.column_names("payments_incoming"), spark[2]))
        self.assertEqual((values["value_date"], values["amount_chf"], values["sender_organisation_id"]),
                         (date(2026, 4, 15), Decimal("2000000.00"), None))
        records = [dict(zip(self.contract.column_names("payments_incoming"), row)) for row in spark]
        self.assertEqual(self.contract.from_spark("payments_incoming", records), self.contract.normalize("payments_incoming", rows))
        with self.assertRaisesRegex(ValueError, "columns outside the contract"):
            self.contract.from_spark("payments_incoming", [dict(records[0], extra=1)])


class ValueTests(unittest.TestCase):
    def test_decimals_are_exact(self):
        self.assertEqual(parse_decimal("6200000.00"), Decimal("6200000.00"))
        self.assertEqual(format_decimal(Decimal("25000000")), "25000000.00")
        self.assertEqual(format_decimal(6200000.0), "6200000.00")
        for bad in (6200000.0, True, "6.2m", "1e6", None):
            with self.assertRaises(ValueError):
                parse_decimal(bad)

    def test_insert_only_keeps_existing_rows_and_adds_missing_keys(self):
        holders = fixtures()["tables"]["core_account_holders"]
        self.assertEqual(insert_only([], holders, ("account_id", "client_id")), holders)
        edited = [dict(holders[0], holder_role="joint")]
        self.assertEqual(insert_only(edited, holders, ("account_id", "client_id")), holders[1:])
        self.assertEqual(insert_only(holders, holders, ["account_id", "client_id"]), [])
        payments = fixtures()["tables"]["payments_incoming"]
        self.assertEqual(insert_only(payments[:1], payments, "payment_id"), payments[1:])

    def test_read_back_values_become_contract_form(self):
        terms = contract()
        record = {"receipt_id": "CL-1001:PAY-0328-01", "client_id": "CL-1001", "account_id": "100-4471",
                  "holder_role": "main", "payment_id": "PAY-0328-01", "value_date": date(2026, 3, 28),
                  "amount_chf": Decimal("25000000.00"), "sender_name": "Contoso Industrial Group",
                  "counts_as_money_from_outside": True, "reason": "Payment from an outside organisation"}
        (row,) = terms.from_spark("client_receipts", [record])
        self.assertEqual((row["value_date"], row["amount_chf"]), ("2026-03-28", "25000000.00"))
        self.assertEqual(terms.row_problems("client_receipts", [row]), [])
        with self.assertRaisesRegex(ValueError, "not a date"):
            terms.from_spark("client_receipts", [dict(record, value_date=datetime(2026, 3, 28, tzinfo=timezone.utc))])


if __name__ == "__main__":
    unittest.main()
