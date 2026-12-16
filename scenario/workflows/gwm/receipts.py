"""Client receipts: the three definitions behind "the money a client received", as tested code.

1. A client's accounts are all accounts the client holds, as main or as joint holder.
2. Money from outside excludes an own transfer from another account the same client holds.
3. Amounts are in CHF, at the rate on the day the money arrived (payments_incoming.amount_chf).

client_receipts derives the client_receipts table from the baseline tables. The GwmClientMap
ontology states the same definitions as rules (ClientAccountsIncludeJointHolders,
MoneyFromOutsideExcludesOwnTransfers, AmountsInChf). amount_due and money_from_outside give both
sides of the source-of-wealth comparison in case 24-117.
"""

from decimal import Decimal

from .contracts import format_decimal, parse_date, parse_decimal

FROM_ORGANISATION = "Payment from an outside organisation"
OWN_TRANSFER = "Own transfer between the client's own accounts"
FROM_OTHER_ACCOUNT = "Transfer from account {account}, which the client doesn't hold"
CENT = Decimal("0.01")


def _index(rows, key, table):
    indexed = {}
    for row in rows:
        if row[key] in indexed:
            raise ValueError(f"{table}: duplicate {key} {row[key]!r}")
        indexed[row[key]] = row
    return indexed


def holdings(tables):
    """{client_id: {account_id: holder_role}}: every account each client holds (definition 1)."""
    held = {}
    for holder in tables["core_account_holders"]:
        held.setdefault(holder["client_id"], {})[holder["account_id"]] = holder["holder_role"]
    return held


def holder_problems(tables):
    """Accounts and holders that disagree: each account has its main holder and nobody else as main holder,
    a personal account has no joint holder, and a joint account has at least one."""
    found = []
    roles = {}
    for holder in tables["core_account_holders"]:
        roles.setdefault(holder["account_id"], []).append((holder["holder_role"], holder["client_id"]))
    for account in tables["core_accounts"]:
        account_id = account["account_id"]
        holders = roles.get(account_id, [])
        mains = [client for role, client in holders if role == "main"]
        if mains != [account["main_holder_client_id"]]:
            found.append(f"core_account_holders[{account_id}]: the main holder must be "
                         f"{account['main_holder_client_id']} alone, found {mains}")
        joint = [client for role, client in holders if role == "joint"]
        if account["account_type"] == "personal" and joint:
            found.append(f"core_account_holders[{account_id}]: a personal account has no joint holders, found {joint}")
        if account["account_type"] == "joint" and not joint:
            found.append(f"core_account_holders[{account_id}]: a joint account needs a joint holder")
    return found


def _sender_name(payment, organisations, accounts, clients):
    if payment["sender_type"] == "organisation":
        organisation = organisations.get(payment["sender_organisation_id"])
        if organisation is None:
            raise ValueError(f"{payment['payment_id']}: unknown organisation {payment['sender_organisation_id']!r}")
        return organisation["name"]
    if payment["sender_type"] != "own_account":
        raise ValueError(f"{payment['payment_id']}: unknown sender type {payment['sender_type']!r}")
    account = accounts.get(payment["sender_account_id"])
    if account is None:
        raise ValueError(f"{payment['payment_id']}: unknown sending account {payment['sender_account_id']!r}")
    holder = clients.get(account["main_holder_client_id"])
    if holder is None:
        raise ValueError(f"{account['account_id']}: unknown main holder {account['main_holder_client_id']!r}")
    return f"{holder['full_name']} (own account {account['account_id']})"


def _classify(payment, client_accounts):
    """(counts as money from outside, reason) for one client (definition 2)."""
    if payment["sender_type"] == "own_account":
        sender = payment["sender_account_id"]
        if sender in client_accounts:
            return False, OWN_TRANSFER
        return True, FROM_OTHER_ACCOUNT.format(account=sender)
    return True, FROM_ORGANISATION


def client_receipts(tables):
    """The derived client_receipts rows: one per payment into an account the client holds as main or joint
    holder, ordered by client, value date and payment."""
    clients = _index(tables["crm_clients"], "client_id", "crm_clients")
    accounts = _index(tables["core_accounts"], "account_id", "core_accounts")
    organisations = _index(tables["ref_organisations"], "organisation_id", "ref_organisations")
    held = holdings(tables)
    rows = []
    for payment in tables["payments_incoming"]:
        if payment["account_id"] not in accounts:
            raise ValueError(f"{payment['payment_id']}: unknown receiving account {payment['account_id']!r}")
        sender = _sender_name(payment, organisations, accounts, clients)
        for client_id in sorted(held):
            role = held[client_id].get(payment["account_id"])
            if role is None:
                continue
            counts, reason = _classify(payment, held[client_id])
            rows.append({
                "receipt_id": f"{client_id}:{payment['payment_id']}",
                "client_id": client_id,
                "account_id": payment["account_id"],
                "holder_role": role,
                "payment_id": payment["payment_id"],
                "value_date": payment["value_date"],
                "amount_chf": format_decimal(parse_decimal(payment["amount_chf"])),
                "sender_name": sender,
                "counts_as_money_from_outside": counts,
                "reason": reason,
            })
    return sorted(rows, key=lambda row: (row["client_id"], row["value_date"], row["payment_id"]))


def amount_due(sale_terms):
    """The amount due to the seller at completion: the headline price less every deduction in the agreement."""
    if not isinstance(sale_terms, dict):
        raise TypeError("amount_due takes one sale_terms row, not the catalog")
    deductions = sale_terms.get("deductions") or []
    if not deductions:
        raise ValueError(f"{sale_terms.get('case_id')}: the sale terms list no deductions")
    total = parse_decimal(sale_terms["price_chf"])
    for deduction in deductions:
        amount = parse_decimal(deduction["amount_chf"])
        if amount < 0 or not deduction.get("section"):
            raise ValueError(f"{sale_terms.get('case_id')}: every deduction needs a section and an amount of 0 or more")
        total -= amount
    if total < 0:
        raise ValueError(f"{sale_terms.get('case_id')}: the deductions exceed the price")
    return total.quantize(CENT)


def money_from_outside(receipts, client_id, year):
    """CHF received by a client in a calendar year from outside the client's own accounts."""
    total = Decimal(0)
    for row in receipts:
        if row["client_id"] == client_id and row["counts_as_money_from_outside"] is True \
                and parse_date(row["value_date"]).year == year:
            total += parse_decimal(row["amount_chf"])
    return total.quantize(CENT)
