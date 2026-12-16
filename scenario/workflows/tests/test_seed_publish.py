"""SeedGwm and VerifyGwm, run locally against in-memory stand-ins for Spark, Delta and OneLake.

Each run executes the notebook cell by cell, with its generated payload rendered in memory from the
repository sources by build_fabric_payloads.rewrite, exactly as it is rendered into the notebook;
nothing calls Fabric or Spark. The stand-ins implement only the calls the notebooks make, with the
semantics the notebooks rely on: Spark's type verification, errorifexists writes, Delta's insert-only
merge on the whole key and notebookutils.fs files.
"""

import ast
import contextlib
import copy
import functools
import io
import json
import re
import sys
import types
import unittest
from datetime import date
from decimal import Decimal
from unittest import mock

from _support import ROOT

import build_fabric_payloads as build  # noqa: E402  (importable through _support)
import gwm  # noqa: E402

WORKSPACE = ROOT / "workspace"
WORKSPACE_ID = "11111111-1111-4111-8111-111111111111"
LAKEHOUSE_ID = "22222222-2222-4222-8222-222222222222"
OTHER_ID = "33333333-3333-4333-8333-333333333333"
LAKEHOUSE_PATH = f"abfss://{WORKSPACE_ID}@onelake.dfs.fabric.microsoft.com/{LAKEHOUSE_ID}"
TABLES = f"{LAKEHOUSE_PATH}/Tables/dbo"
DDL = re.compile(r"(\w+) (STRING|BIGINT|DOUBLE|BOOLEAN|DATE|DECIMAL\((\d+),(\d+)\))")
PYTHON_TYPES = {"STRING": str, "BIGINT": int, "DOUBLE": float, "BOOLEAN": bool, "DATE": date}


class Schema:
    """A Spark schema from DDL, as the notebooks write it: `name TYPE, ...`."""

    def __init__(self, ddl):
        self.columns = [(name, kind, int(precision or 0), int(scale or 0)) for name, kind, precision, scale in DDL.findall(ddl)]
        assert ", ".join(f"{name} {kind}" for name, kind, *_ in self.columns) == ddl, ddl
        self.names = [name for name, *_ in self.columns]

    def simpleString(self):
        return "struct<" + ",".join(f"{name}:{kind.lower()}" for name, kind, *_ in self.columns) + ">"

    def store(self, row):
        """The row as Spark stores it, after createDataFrame's type verification."""
        assert len(row) == len(self.columns), row
        stored = []
        for value, (name, kind, precision, scale) in zip(row, self.columns):
            if value is not None and kind.startswith("DECIMAL"):
                if type(value) is not Decimal or value.as_tuple().exponent < -scale or value.adjusted() >= precision - scale:
                    raise TypeError(f"field {name}: {kind} can not accept object {value!r}")
                value = value.quantize(Decimal(1).scaleb(-scale))
            elif value is not None and type(value) is not PYTHON_TYPES[kind]:
                raise TypeError(f"field {name}: {kind} can not accept object {value!r} in type {type(value)}")
            stored.append(value)
        return tuple(stored)


class Column:
    def __init__(self, name, pattern=None, label=None):
        self.name, self.pattern, self.label = name, pattern, label or name

    def alias(self, label):
        return Column(self.name, self.pattern, label)


FUNCTIONS = types.SimpleNamespace(col=Column, date_format=lambda column, pattern: Column(column.name, pattern))


class Row:
    def __init__(self, values):
        self.values = values

    def asDict(self):
        return dict(self.values)


class Frame:
    def __init__(self, lake, schema, rows):
        self.lake, self.schema, self.rows = lake, schema, rows

    @property
    def write(self):
        return Writer(self)

    def alias(self, name):
        assert name == "source"
        return self

    def select(self, *columns):
        position = {name: index for index, name in enumerate(self.schema.names)}
        records = []
        for row in self.rows:
            values = {}
            for column in columns:
                value = row[position[column.name]]
                if column.pattern is not None and value is not None:
                    assert column.pattern == "yyyy-MM-dd" and type(value) is date
                    value = value.isoformat()
                values[column.label] = value
            records.append(Row(values))
        return types.SimpleNamespace(collect=lambda: list(records))


class Writer:
    def __init__(self, frame):
        self.frame, self.settings = frame, []

    def format(self, name):
        self.settings.append(("format", name))
        return self

    def mode(self, name):
        self.settings.append(("mode", name))
        return self

    def save(self, path):
        assert self.settings == [("format", "delta"), ("mode", "errorifexists")], self.settings
        lake = self.frame.lake
        if lake.exists(path):
            raise RuntimeError(f"[PATH_ALREADY_EXISTS] {path}")
        lake.tables[path] = {"ddl": ", ".join(f"{name} {kind}" for name, kind, *_ in self.frame.schema.columns),
                             "rows": list(self.frame.rows)}
        lake.log.append(("create", path))


class DeltaTable:
    """delta.tables.DeltaTable over the lake's tables: isDeltaTable, forPath and an insert-only merge."""

    def __init__(self, lake, path):
        self.lake, self.path = lake, path

    @staticmethod
    def isDeltaTable(spark, path):
        return path in spark.lake.tables

    @classmethod
    def forPath(cls, spark, path):
        assert path in spark.lake.tables, path
        return cls(spark.lake, path)

    def toDF(self):
        table = self.lake.tables[self.path]
        return Frame(self.lake, Schema(table["ddl"]), list(table["rows"]))

    def alias(self, name):
        assert name == "target"
        return self

    def merge(self, source, condition):
        return Merge(self, source, condition)


class Merge:
    def __init__(self, target, source, condition):
        self.target, self.source, self.inserting = target, source, False
        self.keys = tuple(re.findall(r"target\.(\w+) = source\.\1", condition))
        assert condition == " AND ".join(f"target.{key} = source.{key}" for key in self.keys), condition

    def whenNotMatchedInsertAll(self):
        self.inserting = True
        return self

    def execute(self):
        assert self.inserting, "only whenNotMatchedInsertAll merges are insert-only"
        table = self.target.lake.tables[self.target.path]
        positions = [Schema(table["ddl"]).names.index(key) for key in self.keys]
        present = {tuple(row[index] for index in positions) for row in table["rows"]}
        inserted = 0
        for row in self.source.rows:
            key = tuple(row[index] for index in positions)
            if key not in present:
                table["rows"].append(row)
                present.add(key)
                inserted += 1
        self.target.lake.log.append(("merge", self.target.path, self.keys, inserted))


class Lake:
    """One lakehouse in memory: notebookutils.fs over its files and directories, and its Delta tables by path."""

    def __init__(self):
        self.files, self.directories, self.tables, self.log = {}, set(), {}, []

    def exists(self, path):
        return path in self.files or path in self.directories or path in self.tables

    def head(self, path, max_bytes):
        return self.files[path].encode("utf-8")[:max_bytes].decode("utf-8")

    def mkdirs(self, path):
        self.directories.add(path)
        self.log.append(("mkdirs", path))
        return True

    def put(self, path, content, overwrite):
        if path in self.files and not overwrite:
            raise FileExistsError(path)
        self.files[path] = content
        self.log.append(("put", path))
        return True


class Spark:
    def __init__(self, lake):
        self.lake = lake
        self.conf = types.SimpleNamespace(set=lambda key, value: None)
        self.read = types.SimpleNamespace(format=self.reader)

    def reader(self, name):
        assert name == "delta"
        return types.SimpleNamespace(load=self.load)

    def load(self, path):
        if path not in self.lake.tables:
            raise RuntimeError(f"[DELTA_MISSING_DELTA_TABLE] {path}")
        table = self.lake.tables[path]
        return Frame(self.lake, Schema(table["ddl"]), list(table["rows"]))

    def createDataFrame(self, data, schema):
        schema = Schema(schema)
        return Frame(self.lake, schema, [schema.store(tuple(row)) for row in data])


def modules(lake, workspace_name="gwm-dev", lakehouse_workspace=WORKSPACE_ID):
    """notebookutils, pyspark.sql and delta.tables as the notebooks import them."""
    spark = Spark(lake)

    def get(name, workspace):
        if (name, workspace) != ("GwmData", WORKSPACE_ID):
            raise LookupError(f"no lakehouse {name} in workspace {workspace}")
        return types.SimpleNamespace(id=LAKEHOUSE_ID, workspaceId=lakehouse_workspace, displayName=name)

    context = {"currentWorkspaceId": WORKSPACE_ID, "currentWorkspaceName": workspace_name}
    sql = types.SimpleNamespace(SparkSession=types.SimpleNamespace(builder=types.SimpleNamespace(getOrCreate=lambda: spark)),
                                functions=FUNCTIONS)
    tables = types.SimpleNamespace(DeltaTable=DeltaTable)
    return {"notebookutils": types.SimpleNamespace(runtime=types.SimpleNamespace(context=context),
                                                   lakehouse=types.SimpleNamespace(get=get), fs=lake),
            "pyspark": types.SimpleNamespace(sql=sql), "pyspark.sql": sql,
            "delta": types.SimpleNamespace(tables=tables), "delta.tables": tables}


@functools.lru_cache(maxsize=None)
def notebook(name):
    """(generated blocks, cell sources, compiled cells) of a notebook, its payload rendered from the repository."""
    path = WORKSPACE / f"{name}.Notebook" / "notebook-content.py"
    text, blocks = build.rewrite(path.read_text(encoding="utf-8"), path.relative_to(WORKSPACE).as_posix())
    sources = tuple(chunk.split("# METADATA ********************")[0]
                    for chunk in re.split(r"(?m)^# (?:PARAMETERS )?CELL \*+$", text)[1:])
    return tuple(blocks), sources, tuple(compile(source, f"{name} cell {index}", "exec") for index, source in enumerate(sources))


def run(name, lake, parameters=None, **context):
    """Every cell of a notebook against `lake`, with the parameters Fabric injects; returns (namespace, output)."""
    namespace, output = {"__name__": name}, io.StringIO()
    code = notebook(name)[2]
    with mock.patch.dict(sys.modules, modules(lake, **context)), contextlib.redirect_stdout(output):
        exec(code[0], namespace)
        namespace.update(parameters or {})
        for cell in code[1:]:
            exec(cell, namespace)
    return namespace, output.getvalue()


def functions(source):
    """The unparsed top-level definitions and assignments of a cell, by name."""
    found = {}
    for node in ast.parse(source).body:
        if isinstance(node, ast.FunctionDef):
            found[node.name] = ast.unparse(node)
        elif isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name):
            found[node.targets[0].id] = ast.unparse(node)
    return found


def expected_tables():
    return gwm.lakehouse.derive_tables(build.load_fixtures(), json.loads(build.CONTRACT.read_text(encoding="utf-8")))


def corpus_files():
    return {f"{LAKEHOUSE_PATH}/Files/{path}": text for path, text in build.load_knowledge().items()}


def seeded():
    lake = Lake()
    run("SeedGwm", lake)
    return lake


class NotebookShapeTests(unittest.TestCase):
    def test_the_notebooks_have_the_cells_these_tests_expect(self):
        blocks, seed, _ = notebook("SeedGwm")
        self.assertEqual(blocks, ("coiq:contract", "coiq:fixtures", "coiq:knowledge", "coiq:workflows"))
        self.assertEqual(len(seed), 6)
        self.assertIn("gwm = _coiq_install()", seed[1])
        for index, name in ((2, "spark_rows"), (3, "seed_table"), (4, "publish"), (5, "read_table"), (5, "file_problems")):
            self.assertIn(name, functions(seed[index]), name)
        blocks, verify, _ = notebook("VerifyGwm")
        self.assertEqual(blocks, ("coiq:contract", "coiq:fixtures", "coiq:knowledge", "coiq:workflows"))
        self.assertEqual(len(verify), 3)

    def test_seed_and_verify_share_their_schema_and_read_back_code(self):
        seed, verify = notebook("SeedGwm")[1], notebook("VerifyGwm")[1]
        shared = {**functions(seed[2]), **functions(seed[5])}
        checks = functions(verify[2])
        for name in ("SPARK_TYPES", "spark_type", "spark_ddl", "read_table", "file_problems"):
            self.assertEqual(checks[name], shared[name], name)

    def test_schemas_and_keys_come_from_the_contract(self):
        namespace, _ = run("SeedGwm", Lake())
        self.assertIn("amount_chf DECIMAL(18,2)", namespace["spark_ddl"]("payments_incoming"))
        self.assertIn("value_date DATE", namespace["spark_ddl"]("client_receipts"))
        self.assertIn("counts_as_money_from_outside BOOLEAN", namespace["spark_ddl"]("client_receipts"))
        self.assertEqual(namespace["key_columns"]("core_account_holders"), ["account_id", "client_id"])
        self.assertEqual(namespace["key_columns"]("client_receipts"), ["receipt_id"])


class SeedTests(unittest.TestCase):
    def test_a_first_run_creates_every_table_and_writes_every_document(self):
        lake = Lake()
        namespace, output = run("SeedGwm", lake)
        expected = expected_tables()
        self.assertEqual(sorted(lake.tables), sorted(f"{TABLES}/{name}" for name in expected))
        for name, rows in expected.items():
            self.assertEqual(namespace["read_table"](name), rows, name)
        files = corpus_files()
        self.assertEqual(lake.files, files)
        self.assertEqual(sorted(f"{LAKEHOUSE_PATH}/{path}" for path in namespace["written"]), sorted(files))
        self.assertLessEqual({"archived", "draft"}, {document["status"] for document in namespace["documents"]},
                             "archived and draft documents are written too; the sources' folders decide indexing")
        self.assertEqual([entry for entry in lake.log if entry[0] in ("create", "merge")],
                         [("create", f"{TABLES}/{name}") for name in expected])
        self.assertIn(f"Seeded and verified in gwm-dev: {len(expected)} tables and {len(files)} knowledge document(s)", output)

    def test_the_read_back_takes_the_derived_tables_form(self):
        namespace, _ = run("SeedGwm", Lake())
        payments = {row["payment_id"]: row for row in namespace["read_table"]("payments_incoming")}
        self.assertEqual((payments["PAY-0328-02"]["amount_chf"], payments["PAY-0328-02"]["value_date"]),
                         ("6200000.00", "2026-03-28"))
        self.assertIsNone(payments["PAY-0328-02"]["sender_account_id"])
        receipts = {row["receipt_id"]: row for row in namespace["read_table"]("client_receipts")}
        self.assertEqual(receipts["CL-1001:PAY-0328-02"]["holder_role"], "joint")
        self.assertIs(receipts["CL-1001:PAY-0415-01"]["counts_as_money_from_outside"], False)
        self.assertIsNone(namespace["read_table"]("not_a_table"))

    def test_a_rerun_inserts_and_writes_nothing(self):
        lake = seeded()
        before, start = copy.deepcopy((lake.files, lake.tables)), len(lake.log)
        namespace, output = run("SeedGwm", lake)
        self.assertEqual((lake.files, lake.tables), before)
        self.assertEqual(namespace["written"], [])
        self.assertEqual([entry for entry in lake.log[start:] if entry[0] != "merge"], [])
        self.assertEqual([entry[3] for entry in lake.log[start:]], [0] * len(lake.tables))
        self.assertIn("0 new document(s)", output)

    def test_missing_rows_and_documents_are_added_by_their_whole_key(self):
        lake = seeded()
        holders = lake.tables[f"{TABLES}/core_account_holders"]["rows"]
        joint = next(row for row in holders if row[:2] == ("100-5820", "CL-1001"))
        holders.remove(joint)
        missing = sorted(lake.files)[-1]
        text = lake.files.pop(missing)
        start = len(lake.log)
        run("SeedGwm", lake)
        self.assertIn(joint, holders)
        self.assertEqual(len(holders), 3)
        self.assertIn(("merge", f"{TABLES}/core_account_holders", ("account_id", "client_id"), 1), lake.log[start:])
        self.assertEqual(lake.files[missing], text)

    def test_a_changed_row_is_kept_and_reported(self):
        lake = seeded()
        payments = lake.tables[f"{TABLES}/payments_incoming"]
        position = Schema(payments["ddl"]).names.index("amount_chf")
        index = next(index for index, row in enumerate(payments["rows"]) if row[0] == "PAY-0328-02")
        changed = payments["rows"][index][:position] + (Decimal("6300000.00"),) + payments["rows"][index][position + 1:]
        payments["rows"][index] = changed
        with self.assertRaisesRegex(AssertionError, r"payments_incoming\[PAY-0328-02\]: differs from the expected row in amount_chf"):
            run("SeedGwm", lake)
        self.assertEqual(payments["rows"][index], changed)

    def test_a_changed_document_stops_the_run_and_is_never_overwritten(self):
        lake = seeded()
        target = sorted(lake.files)[0]
        lake.files[target] = "edited in the lakehouse"
        with self.assertRaisesRegex(ValueError, "never overwritten"):
            run("SeedGwm", lake)
        self.assertEqual(lake.files[target], "edited in the lakehouse")

    def test_an_incompatible_table_stops_the_run(self):
        lake = seeded()
        receipts = lake.tables[f"{TABLES}/client_receipts"]
        receipts["ddl"] = receipts["ddl"].replace("amount_chf DECIMAL(18,2)", "amount_chf DOUBLE")
        with self.assertRaisesRegex(ValueError, "Existing schema differs from the contract: client_receipts"):
            run("SeedGwm", lake)
        lake = Lake()
        lake.directories.add(f"{TABLES}/crm_clients")
        with self.assertRaisesRegex(ValueError, "Refusing to replace a non-Delta path"):
            run("SeedGwm", lake)
        self.assertEqual(lake.tables, {})

    def test_demo_data_needs_a_dev_or_test_workspace_or_an_explicit_boolean(self):
        for parameters, message in (({}, "restricted to -dev/-test workspaces"),
                                    ({"allow_other_workspaces": "true"}, "must be a Boolean")):
            lake = Lake()
            with self.subTest(parameters=parameters), self.assertRaisesRegex(ValueError, message):
                run("SeedGwm", lake, parameters, workspace_name="gwm-prod")
            self.assertEqual(lake.log, [])
        lake = Lake()
        run("SeedGwm", lake, {"allow_other_workspaces": True}, workspace_name="gwm-prod")
        self.assertEqual(len(lake.tables), len(expected_tables()))

    def test_only_the_current_workspaces_lakehouse_is_seeded(self):
        lake = Lake()
        with self.assertRaisesRegex(ValueError, "Refusing to seed a lakehouse outside the current workspace"):
            run("SeedGwm", lake, lakehouse_workspace=OTHER_ID)
        with self.assertRaisesRegex(LookupError, "no lakehouse Other"):
            run("SeedGwm", lake, {"lakehouse_name": "Other"})
        self.assertEqual(lake.log, [])


class VerifyTests(unittest.TestCase):
    def test_verify_passes_after_seeding_and_writes_nothing(self):
        lake = seeded()
        before, start = copy.deepcopy((lake.files, lake.directories, lake.tables)), len(lake.log)
        _, output = run("VerifyGwm", lake)
        self.assertEqual(lake.log[start:], [])
        self.assertEqual((lake.files, lake.directories, lake.tables), before)
        self.assertIn(f"Verified GwmData: {len(lake.tables)} tables and {len(corpus_files())} knowledge document(s).", output)

    def test_verify_reports_every_problem_it_finds(self):
        lake = seeded()
        del lake.tables[f"{TABLES}/crm_cases"]
        first, second = sorted(lake.files)[:2]
        del lake.files[first]
        lake.files[second] = "changed"
        receipt = lake.tables[f"{TABLES}/client_receipts"]["rows"].pop()
        with self.assertRaises(AssertionError) as raised:
            run("VerifyGwm", lake)
        message = str(raised.exception)
        for problem in ("crm_cases: table is missing", f"{first[len(LAKEHOUSE_PATH) + 1:]}: not written",
                        f"{second[len(LAKEHOUSE_PATH) + 1:]}: differs from the reviewed document",
                        f"client_receipts[{receipt[0]}]: the expected row is missing"):
            self.assertIn(problem, message)

    def test_verify_refuses_another_schema_or_workspace(self):
        lake = seeded()
        lake.tables[f"{TABLES}/crm_clients"]["ddl"] += ", extra STRING"
        lake.tables[f"{TABLES}/crm_clients"]["rows"] = [row + (None,) for row in lake.tables[f"{TABLES}/crm_clients"]["rows"]]
        with self.assertRaisesRegex(ValueError, "crm_clients does not have the contract schema"):
            run("VerifyGwm", lake)
        with self.assertRaisesRegex(ValueError, "Refusing to read a lakehouse outside the current workspace"):
            run("VerifyGwm", seeded(), lakehouse_workspace=OTHER_ID)


if __name__ == "__main__":
    unittest.main()
