import copy
import unittest
from decimal import Decimal

from _support import fixtures

from gwm import amount_due, client_receipts, money_from_outside
from gwm.receipts import FROM_ORGANISATION, OWN_TRANSFER


def receipt(client, account, role, payment, value_date, amount, sender, counts, reason):
    return {"receipt_id": f"{client}:{payment}", "client_id": client, "account_id": account, "holder_role": role,
            "payment_id": payment, "value_date": value_date, "amount_chf": amount, "sender_name": sender,
            "counts_as_money_from_outside": counts, "reason": reason}


EXPECTED = [
    receipt("CL-1001", "100-4471", "main", "PAY-0328-01", "2026-03-28", "25000000.00", "Contoso Industrial Group", True,
            FROM_ORGANISATION),
    receipt("CL-1001", "100-5820", "joint", "PAY-0328-02", "2026-03-28", "6200000.00", "Contoso Industrial Group", True,
            FROM_ORGANISATION),
    receipt("CL-1001", "100-5820", "joint", "PAY-0415-01", "2026-04-15", "2000000.00",
            "Elena Fischer (own account 100-4471)", False, "Own transfer between the client's own accounts"),
    receipt("CL-1002", "100-5820", "main", "PAY-0328-02", "2026-03-28", "6200000.00", "Contoso Industrial Group", True,
            FROM_ORGANISATION),
    receipt("CL-1002", "100-5820", "main", "PAY-0415-01", "2026-04-15", "2000000.00",
            "Elena Fischer (own account 100-4471)", True, "Transfer from account 100-4471, which the client doesn't hold"),
]


class ClientReceiptTests(unittest.TestCase):
    def setUp(self):
        self.tables = fixtures()["tables"]
        self.receipts = client_receipts(self.tables)

    def test_the_expected_rows_in_client_date_payment_order(self):
        self.assertEqual(self.receipts, EXPECTED)
        self.assertEqual(OWN_TRANSFER, "Own transfer between the client's own accounts")

    def test_elena_received_31_2m_from_outside_in_2026(self):
        self.assertEqual(money_from_outside(self.receipts, "CL-1001", 2026), Decimal("31200000.00"))
        self.assertEqual(str(money_from_outside(self.receipts, "CL-1001", 2026)), "31200000.00")
        self.assertEqual(money_from_outside(self.receipts, "CL-1001", 2025), Decimal("0.00"))
        self.assertEqual(money_from_outside(self.receipts, "CL-1002", 2026), Decimal("8200000.00"))
        self.assertEqual(money_from_outside(self.receipts, "CL-2001", 2026), Decimal("0.00"))

    def test_received_matches_the_amount_due_at_completion(self):
        (terms,) = fixtures()["catalogs"]["sale_terms"]
        self.assertEqual(amount_due(terms), Decimal("31200000.00"))
        self.assertEqual(amount_due(terms), money_from_outside(self.receipts, "CL-1001", 2026))

    def test_definition_1_a_clients_accounts_include_joint_holdings(self):
        without_joint = copy.deepcopy(self.tables)
        without_joint["core_account_holders"] = [row for row in without_joint["core_account_holders"]
                                                 if row["holder_role"] == "main"]
        receipts = client_receipts(without_joint)
        self.assertEqual([row["receipt_id"] for row in receipts if row["client_id"] == "CL-1001"], ["CL-1001:PAY-0328-01"])
        self.assertEqual(money_from_outside(receipts, "CL-1001", 2026), Decimal("25000000.00"))

    def test_definition_2_only_the_same_clients_own_transfer_is_left_out(self):
        own = [row for row in self.receipts if row["payment_id"] == "PAY-0415-01"]
        self.assertEqual([(row["client_id"], row["counts_as_money_from_outside"]) for row in own],
                         [("CL-1001", False), ("CL-1002", True)])
        moved = copy.deepcopy(self.tables)
        moved["payments_incoming"][2]["sender_account_id"] = "100-5820"
        self.assertEqual([(row["client_id"], row["counts_as_money_from_outside"]) for row in client_receipts(moved)
                          if row["payment_id"] == "PAY-0415-01"], [("CL-1001", False), ("CL-1002", False)])

    def test_definition_3_amounts_are_chf_with_two_decimals(self):
        self.assertTrue(all(isinstance(row["amount_chf"], str) and row["amount_chf"].endswith(".00") for row in self.receipts))
        whole = copy.deepcopy(self.tables)
        whole["payments_incoming"][0]["amount_chf"] = "25000000"
        self.assertEqual(client_receipts(whole)[0]["amount_chf"], "25000000.00")
        inexact = copy.deepcopy(self.tables)
        inexact["payments_incoming"][0]["amount_chf"] = 25000000.0
        with self.assertRaisesRegex(ValueError, "not a decimal"):
            client_receipts(inexact)

    def test_a_client_without_accounts_has_no_receipts_and_the_order_is_stable(self):
        self.assertNotIn("CL-2001", {row["client_id"] for row in self.receipts})
        shuffled = copy.deepcopy(self.tables)
        shuffled["payments_incoming"].reverse()
        shuffled["core_account_holders"].reverse()
        self.assertEqual(client_receipts(shuffled), EXPECTED)

    def test_unknown_senders_and_sender_types_are_refused(self):
        for column, value, message in (("sender_organisation_id", "ORG-NOBODY", "unknown organisation"),
                                       ("sender_type", "cash", "unknown sender type")):
            tables = copy.deepcopy(self.tables)
            tables["payments_incoming"][0][column] = value
            with self.assertRaisesRegex(ValueError, message):
                client_receipts(tables)


class AmountDueTests(unittest.TestCase):
    def setUp(self):
        (self.terms,) = fixtures()["catalogs"]["sale_terms"]

    def test_price_less_every_deduction(self):
        self.assertEqual(Decimal(self.terms["price_chf"]) - sum(Decimal(item["amount_chf"]) for item in self.terms["deductions"]),
                         Decimal("31200000.00"))
        self.assertEqual(amount_due(dict(self.terms, deductions=self.terms["deductions"][:3])), Decimal("37100000.00"))

    def test_bad_terms_are_refused(self):
        with self.assertRaisesRegex(TypeError, "one sale_terms row"):
            amount_due([self.terms])
        for terms, message in ((dict(self.terms, deductions=[]), "no deductions"),
                               (dict(self.terms, price_chf="10000000.00"), "exceed the price"),
                               (dict(self.terms, price_chf=48000000.0), "not a decimal"),
                               (dict(self.terms, deductions=[dict(self.terms["deductions"][0], section="")]),
                                "needs a section")):
            with self.assertRaisesRegex(ValueError, message):
                amount_due(terms)


if __name__ == "__main__":
    unittest.main()
