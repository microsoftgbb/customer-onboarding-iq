"""What the GwmData lakehouse holds: the seven tables SeedGwm writes and the read-back check.

derive_tables validates the reviewed baseline fixtures against the contract and adds the derived
client_receipts table. SeedGwm writes the result insert-only, then it and VerifyGwm compare what
they read back with check_read_back. A stored row that differs is reported, never repaired:
insert-only seeding cannot change an existing row.
"""

from .contracts import Contract, contract_value, parse_date
from .receipts import client_receipts, holder_problems

# Derived table -> the tested rule that computes it from the baseline tables.
DERIVED = {"client_receipts": client_receipts}


def _contract(contract):
    terms = contract if isinstance(contract, Contract) else Contract(contract)
    problems = terms.problems()
    if sorted(terms.names(("derived",))) != sorted(DERIVED):
        problems.append(f"derived tables {terms.names(('derived',))} differ from the rules for {sorted(DERIVED)}")
    if problems:
        raise ValueError("The table contract is inconsistent: " + "; ".join(problems[:20]))
    return terms


def derive_tables(fixtures, contract):
    """All seven contract tables, keyed by name in contract order: the baseline fixtures and the derived rows.

    `fixtures` is {"as_of_date": ..., "tables": baseline rows by table, "catalogs": ...} and `contract` the
    parsed contract document. Rows are in contract form; any contract violation raises ValueError.
    """
    terms = _contract(contract)
    parse_date(fixtures.get("as_of_date"))
    tables = fixtures.get("tables", {})
    baseline = terms.names(("baseline",))
    unknown = sorted(set(tables) - set(baseline))
    missing = sorted(set(baseline) - set(tables))
    if unknown or missing:
        raise ValueError(f"the fixtures must hold exactly the baseline tables: missing {missing}, unknown {unknown}")
    copied = {name: [dict(row) for row in tables[name]] for name in baseline}
    problems = terms.dataset_problems(copied)
    problems += holder_problems(copied) if not problems else []
    if problems:
        raise ValueError("The baseline fixtures violate the contract: " + "; ".join(problems[:20]))
    result = {name: terms.normalize(name, copied[name]) if name in copied else
              terms.normalize(name, DERIVED[name](copied)) for name in terms.names()}
    problems = terms.dataset_problems(result)
    if problems:
        raise ValueError("The derived tables violate the contract: " + "; ".join(problems[:20]))
    return result


def _show(key):
    return ", ".join(str(part) for part in key) if isinstance(key, tuple) else str(key)


def _keyed(terms, name, rows, label):
    """({key: row in contract form}, problems) for one table's rows."""
    columns = terms.columns(name)
    known = {column["name"] for column in columns}
    found = []
    outside = sorted({column for row in rows for column in row} - known)
    if outside:
        found.append(f"{name}: {label} columns outside the contract: {outside}")
    keyed = {}
    for row in rows:
        key = terms.row_key(name, row)
        normalized = {}
        for column in columns:
            try:
                normalized[column["name"]] = contract_value(column, row.get(column["name"]))
            except ValueError as error:
                found.append(f"{name}[{_show(key)}].{column['name']}: cannot read the {label} value ({error})")
                normalized[column["name"]] = row.get(column["name"])
        if key in keyed:
            found.append(f"{name}[{_show(key)}]: duplicate key in the {label} rows")
            continue
        keyed[key] = normalized
    return keyed, found


def check_read_back(contract, expected, actual):
    """Problems with tables read back from the lakehouse; an empty list means they match.

    `expected` holds the tables derive_tables returned; `actual` the tables found in the lakehouse, rows as
    dicts (dates, timestamps and decimals may be Python objects or contract strings). Tables are compared by
    key, column by column, after normalizing both sides to contract form.
    """
    terms = Contract(contract)
    names = terms.names()
    found = [f"{name}: table is not in the contract" for name in sorted((set(expected) | set(actual)) - set(names))]
    for name in names:
        if name not in expected and name not in actual:
            continue
        if name not in actual:
            found.append(f"{name}: table is missing")
            continue
        if name not in expected:
            found.append(f"{name}: table is not expected")
            continue
        want, problems = _keyed(terms, name, expected[name], "expected")
        have, read = _keyed(terms, name, actual[name], "read-back")
        found += problems + read
        for key in sorted(want.keys() - have.keys(), key=str):
            found.append(f"{name}[{_show(key)}]: the expected row is missing")
        for key in sorted(have.keys() - want.keys(), key=str):
            found.append(f"{name}[{_show(key)}]: not an expected row")
        for key in sorted(want.keys() & have.keys(), key=str):
            changed = [column for column in terms.column_names(name) if have[key][column] != want[key][column]
                       or isinstance(have[key][column], bool) != isinstance(want[key][column], bool)]
            if changed:
                found.append(f"{name}[{_show(key)}]: differs from the expected row in {', '.join(changed)}")
    return found
