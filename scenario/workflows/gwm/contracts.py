"""Table-contract validation, Spark schemas and keys for the GwmData lakehouse.

Standard library only, Python 3.10+: Fabric notebooks embed this module, so it must not depend
on the repository layout, the network or a package index.

Rows in contract form hold dates as ISO strings, timestamps as UTC strings ending in Z, decimals
as strings with the column's scale (such as "25000000.00") and booleans as bool.
"""

import re
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation

CONTRACT_NAME = "coiq.gwm-tables.v1"

# Logical type -> (Spark DDL type, ontology TMDL data type). Graph in Fabric has no Decimal type, so a
# decimal column binds to a double property; Spark adds the column's precision and scale.
TYPES = {
    "string": ("STRING", "string"),
    "integer": ("BIGINT", "int64"),
    "double": ("DOUBLE", "double"),
    "decimal": ("DECIMAL", "double"),
    "boolean": ("BOOLEAN", "boolean"),
    "date": ("DATE", "dateTime"),
    "timestamp": ("TIMESTAMP", "dateTime"),
}
NUMERIC = ("integer", "double", "decimal")
TABLE_KINDS = ("baseline", "derived")
CHECK_KINDS = ("exactly_one_of", "present_iff", "ordered")
COLUMN_FIELDS = {"name", "type", "nullable", "description", "enum", "pattern", "references", "minimum", "maximum",
                 "precision", "scale"}
DEFAULT_PRECISION = 18
DEFAULT_SCALE = 2


def parse_date(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError(f"not an ISO date: {value!r}")
    return date.fromisoformat(value)


def parse_timestamp(value):
    """Parse a UTC timestamp written as YYYY-MM-DDTHH:MM:SS[.ffffff]Z."""
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z", value):
        raise ValueError(f"not a UTC timestamp ending in Z: {value!r}")
    return datetime.fromisoformat(value[:-1]).replace(tzinfo=timezone.utc)


def format_timestamp(moment):
    if moment.tzinfo is None:
        raise ValueError("timestamps must be timezone-aware")
    return moment.astimezone(timezone.utc).replace(microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_decimal(value):
    """An exact Decimal from a string such as "25000000.00", an int or a Decimal; floats are inexact and refused."""
    if isinstance(value, Decimal):
        number = value
    elif isinstance(value, int) and not isinstance(value, bool):
        number = Decimal(value)
    elif isinstance(value, str) and re.fullmatch(r"-?[0-9]+(\.[0-9]+)?", value):
        number = Decimal(value)
    else:
        raise ValueError(f"not a decimal: {value!r}")
    if not number.is_finite():
        raise ValueError(f"not a finite decimal: {value!r}")
    return number


def format_decimal(value, scale=DEFAULT_SCALE):
    """The contract form of a decimal: a plain string with exactly `scale` decimals, such as "25000000.00"."""
    if isinstance(value, float):
        # Only read-back normalization meets floats; repr is their shortest exact round trip.
        value = repr(value)
    try:
        number = parse_decimal(value).quantize(Decimal(1).scaleb(-scale))
    except InvalidOperation as error:
        raise ValueError(f"cannot hold {value!r} with {scale} decimals") from error
    return f"{number:f}"


def pascal_case(name):
    """The ontology property name of a column: client_id -> ClientId."""
    return "".join(part[:1].upper() + part[1:] for part in name.split("_"))


def key_of(row, key):
    """The key value of a row: one value for a single key column, a tuple for a composite key."""
    if isinstance(key, str):
        return row.get(key)
    return tuple(row.get(column) for column in key)


def insert_only(existing, incoming, key):
    """Rows of `incoming` whose key is absent from `existing` (Delta whenNotMatchedInsertAll)."""
    present = {_hashable(key_of(row, key)) for row in existing}
    inserted = []
    for row in incoming:
        value = _hashable(key_of(row, key))
        if value not in present:
            present.add(value)
            inserted.append(row)
    return inserted


def contract_value(column, value):
    """A read-back value in contract form; raises ValueError when it cannot be one."""
    if value is None:
        return None
    kind = column["type"]
    if kind == "decimal":
        return format_decimal(value, _decimal_shape(column)[1])
    if kind == "date" and not isinstance(value, str):
        if isinstance(value, datetime) or not isinstance(value, date):
            raise ValueError(f"not a date: {value!r}")
        return value.isoformat()
    if kind == "timestamp" and not isinstance(value, str):
        if not isinstance(value, datetime):
            raise ValueError(f"not a timestamp: {value!r}")
        return format_timestamp(value if value.tzinfo else value.replace(tzinfo=timezone.utc))
    if kind == "double" and isinstance(value, Decimal):
        return float(value)
    return value


class Contract:
    """The versioned table contract (scenario/data/contracts/gwm-tables.v1.json)."""

    def __init__(self, document):
        if isinstance(document, Contract):
            document = document.document
        if not isinstance(document, dict) or document.get("contract") != CONTRACT_NAME:
            found = document.get("contract") if isinstance(document, dict) else type(document).__name__
            raise ValueError(f"expected contract {CONTRACT_NAME}, got {found!r}")
        self.document = document
        self.tables = {table["name"]: table for table in document["tables"]}

    def names(self, kinds=None):
        return [name for name, table in self.tables.items() if kinds is None or table["kind"] in kinds]

    def table(self, name):
        if name not in self.tables:
            raise KeyError(f"unknown table {name!r}")
        return self.tables[name]

    def columns(self, name):
        return self.table(name)["columns"]

    def column(self, name, column_name):
        for column in self.columns(name):
            if column["name"] == column_name:
                return column
        raise KeyError(f"unknown column {name}.{column_name}")

    def column_names(self, name):
        return [column["name"] for column in self.columns(name)]

    def key(self, name):
        """The key column, or a tuple of columns for a composite key such as core_account_holders'."""
        key = self.table(name)["key"]
        return key if isinstance(key, str) else tuple(key)

    def key_columns(self, name):
        key = self.key(name)
        return (key,) if isinstance(key, str) else key

    def row_key(self, name, row):
        return key_of(row, self.key(name))

    def merge_condition(self, name, target="target", source="source"):
        """The Delta merge condition that matches rows by key."""
        return " AND ".join(f"{target}.{column} = {source}.{column}" for column in self.key_columns(name))

    def spark_type(self, column):
        if column["type"] == "decimal":
            return "DECIMAL({0},{1})".format(*_decimal_shape(column))
        return TYPES[column["type"]][0]

    def spark_ddl(self, name):
        return ", ".join(f"{column['name']} {self.spark_type(column)}" for column in self.columns(name))

    def tmdl_columns(self, name):
        """(column, TMDL data type) pairs for checking an ontology table definition."""
        return [(column["name"], TYPES[column["type"]][1]) for column in self.columns(name)]

    def problems(self):
        """Self-consistency problems of the contract itself."""
        found = []
        declared = self.document.get("types", list(TYPES))
        found += [f"type {kind!r} is not supported" for kind in declared if kind not in TYPES]
        seen = set()
        for table in self.document["tables"]:
            name = table.get("name")
            if name in seen:
                found.append(f"{name}: duplicate table")
            seen.add(name)
            if table.get("kind") not in TABLE_KINDS:
                found.append(f"{name}: unknown kind {table.get('kind')!r}")
            columns = {column.get("name"): column for column in table.get("columns", [])}
            if len(columns) != len(table.get("columns", [])):
                found.append(f"{name}: duplicate column")
            key = table.get("key")
            keys = [key] if isinstance(key, str) else key if isinstance(key, list) else []
            if not keys or not all(isinstance(part, str) for part in keys) or len(set(keys)) != len(keys):
                found.append(f"{name}: the key must be a column name or a list of distinct column names")
                keys = []
            for part in keys:
                if part not in columns:
                    found.append(f"{name}: key {part!r} is not a column")
                elif columns[part].get("nullable"):
                    found.append(f"{name}.{part}: a key cannot be nullable")
            for column in table.get("columns", []):
                found += self._column_problems(name, column, declared)
            for check in table.get("checks", []):
                if check.get("kind") not in CHECK_KINDS:
                    found.append(f"{name}: unknown check {check.get('kind')!r}")
                referenced = check.get("columns", []) + [check.get(field) for field in ("column", "start", "end") if check.get(field)]
                referenced += [check["when"]["column"]] if "when" in check else []
                for column_name in referenced:
                    if column_name not in columns:
                        found.append(f"{name}: check uses unknown column {column_name!r}")
        return found

    def _column_problems(self, name, column, declared):
        label = f"{name}.{column.get('name')}"
        kind = column.get("type")
        found = []
        if set(column) - COLUMN_FIELDS:
            found.append(f"{label}: unknown fields {sorted(set(column) - COLUMN_FIELDS)}")
        if kind not in TYPES or kind not in declared:
            return found + [f"{label}: unknown type {kind!r}"]
        if kind == "decimal":
            precision, scale = _decimal_shape(column)
            if not all(isinstance(value, int) and not isinstance(value, bool) for value in (precision, scale)) \
                    or not 0 <= scale <= precision <= 38:
                return found + [f"{label}: precision and scale need 0 <= scale <= precision <= 38"]
        elif {"precision", "scale"} & set(column):
            found.append(f"{label}: only decimal columns have a precision and scale")
        if "pattern" in column and kind != "string":
            found.append(f"{label}: only string columns have a pattern")
        for bound in ("minimum", "maximum"):
            if bound in column and (kind not in NUMERIC or isinstance(column[bound], bool)
                                    or not isinstance(column[bound], (int, float))):
                found.append(f"{label}: {bound} needs a numeric column and a number")
        for value in column.get("enum", []):
            if not _value_ok(column, value):
                found.append(f"{label}: enum value {value!r} does not match the type")
        reference = column.get("references")
        if reference:
            target, _, target_column = reference.partition(".")
            if target not in self.tables or self.tables[target].get("key") != target_column:
                found.append(f"{label}: reference {reference!r} is not a single-column table key")
        return found

    def normalize(self, name, rows):
        """Rows in column order, with omitted nullable columns set to None."""
        columns = self.column_names(name)
        return [{column: row.get(column) for column in columns} for row in rows]

    def row_problems(self, name, rows):
        """Type, nullability, enum, pattern, range, uniqueness and row-check problems."""
        table = self.table(name)
        columns = {column["name"]: column for column in table["columns"]}
        found = []
        keys = set()
        for index, row in enumerate(rows):
            key = _hashable(self.row_key(name, row))
            label = f"{name}[{index if key is None else _show(key)}]"
            for unknown in sorted(set(row) - set(columns)):
                found.append(f"{label}: unknown column {unknown!r}")
            for column_name, column in columns.items():
                value = row.get(column_name)
                if value is None:
                    if not column.get("nullable"):
                        found.append(f"{label}.{column_name}: required")
                    continue
                if not _value_ok(column, value):
                    found.append(f"{label}.{column_name}: {value!r} is not {_describe(column)}")
                    continue
                if "enum" in column and value not in column["enum"]:
                    found.append(f"{label}.{column_name}: {value!r} is not one of {column['enum']}")
                if "pattern" in column and not re.search(column["pattern"], value):
                    found.append(f"{label}.{column_name}: {value!r} does not match {column['pattern']}")
                if "minimum" in column and _comparable(column, value) < column["minimum"]:
                    found.append(f"{label}.{column_name}: below {column['minimum']}")
                if "maximum" in column and _comparable(column, value) > column["maximum"]:
                    found.append(f"{label}.{column_name}: above {column['maximum']}")
            if key in keys:
                found.append(f"{label}: duplicate key")
            keys.add(key)
            for check in table.get("checks", []):
                found.extend(_check_problems(label, check, row, columns))
        return found

    def dataset_problems(self, dataset):
        """Row problems plus references between the tables present in `dataset`."""
        found = []
        for name, rows in dataset.items():
            found.extend(self.row_problems(name, rows))
        for name, rows in dataset.items():
            for column in self.columns(name):
                reference = column.get("references")
                if not reference:
                    continue
                target, _, target_column = reference.partition(".")
                if target not in dataset:
                    continue
                known = {_hashable(row.get(target_column)) for row in dataset[target]}
                for row in rows:
                    value = row.get(column["name"])
                    if value is not None and _hashable(value) not in known:
                        found.append(f"{name}[{_show(self.row_key(name, row))}].{column['name']}: "
                                     f"unknown {reference} {value!r}")
        return found

    def spark_rows(self, name, rows):
        """Tuples in column order, with dates, UTC timestamps and decimals converted for createDataFrame."""
        converted = []
        for row in self.normalize(name, rows):
            values = []
            for column in self.columns(name):
                value = row[column["name"]]
                if value is not None and column["type"] in ("date", "timestamp", "decimal"):
                    value = _comparable(column, value)
                elif value is not None and column["type"] == "double":
                    value = float(value)
                values.append(value)
            converted.append(tuple(values))
        return converted

    def from_spark(self, name, records):
        """Contract rows from read-back Spark records (Row.asDict()), the inverse of spark_rows.

        Dates and timestamps may already be ISO strings: notebooks format them in Spark with the session time
        zone pinned to UTC, because collect() converts timestamps with the driver's local zone. Naive datetimes
        are read as UTC, and decimals become strings with the column's scale.
        """
        columns = self.columns(name)
        rows = []
        for record in records:
            unknown = sorted(set(record) - {column["name"] for column in columns})
            if unknown:
                raise ValueError(f"{name}: columns outside the contract: {unknown}")
            rows.append({column["name"]: contract_value(column, record.get(column["name"])) for column in columns})
        return rows


def _decimal_shape(column):
    return column.get("precision", DEFAULT_PRECISION), column.get("scale", DEFAULT_SCALE)


def _value_ok(column, value):
    kind = column.get("type")
    if kind == "string":
        return isinstance(value, str)
    if kind == "integer":
        return isinstance(value, int) and not isinstance(value, bool)
    if kind == "double":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    if kind == "decimal":
        precision, scale = _decimal_shape(column)
        pattern = rf"-?([0-9]+)\.[0-9]{{{scale}}}" if scale else r"-?([0-9]+)"
        match = re.fullmatch(pattern, value) if isinstance(value, str) else None
        return match is not None and len(match.group(1).lstrip("0")) <= precision - scale
    if kind == "boolean":
        return isinstance(value, bool)
    try:
        if kind == "date":
            parse_date(value)
        elif kind == "timestamp":
            parse_timestamp(value)
        else:
            return False
    except ValueError:
        return False
    return True


def _comparable(column, value):
    kind = column.get("type")
    if kind == "date":
        return parse_date(value)
    if kind == "timestamp":
        return parse_timestamp(value)
    if kind == "decimal":
        return parse_decimal(value)
    return value


def _describe(column):
    if column["type"] == "decimal":
        return "a decimal({0},{1}) string".format(*_decimal_shape(column))
    return column["type"]


def _hashable(value):
    try:
        hash(value)
    except TypeError:
        return repr(value)
    return value


def _show(key):
    return ", ".join(str(part) for part in key) if isinstance(key, tuple) else str(key)


def _check_problems(label, check, row, columns):
    kind = check["kind"]
    if kind == "exactly_one_of":
        present = [column for column in check["columns"] if row.get(column) is not None]
        if len(present) != 1:
            return [f"{label}: exactly one of {check['columns']} is required, found {present}"]
    elif kind == "present_iff":
        condition = row.get(check["when"]["column"]) == check["when"]["equals"]
        if condition != (row.get(check["column"]) is not None):
            return [f"{label}.{check['column']}: must be present only when {check['when']['column']} is {check['when']['equals']!r}"]
    elif kind == "ordered":
        start, end = row.get(check["start"]), row.get(check["end"])
        column = columns[check["start"]]
        if start is not None and end is not None and _value_ok(column, start) and _value_ok(column, end):
            if _comparable(column, start) > _comparable(column, end):
                return [f"{label}: {check['start']} is after {check['end']}"]
    return []
