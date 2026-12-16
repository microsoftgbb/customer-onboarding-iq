import ast
import contextlib
import io
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from _support import contract_document, corpus, fixtures

import build_fabric_payloads as build
from gwm import amount_due, derive_tables, documents

NOTEBOOK = """# Fabric notebook source

# CELL ********************

before = 1
# BEGIN GENERATED coiq:contract
stale
# END GENERATED coiq:contract
# BEGIN GENERATED coiq:fixtures
# END GENERATED coiq:fixtures
# BEGIN GENERATED coiq:knowledge
# END GENERATED coiq:knowledge
# BEGIN GENERATED coiq:workflows
# END GENERATED coiq:workflows
after = 2
"""


def temporary_directory(test):
    directory = Path(tempfile.mkdtemp())
    test.addCleanup(shutil.rmtree, directory)
    return directory


class PayloadBuilderTests(unittest.TestCase):
    def setUp(self):
        self.workspace = temporary_directory(self)
        self.notebook = self.workspace / "SeedExample.Notebook" / "notebook-content.py"
        self.notebook.parent.mkdir()
        self.notebook.write_text(NOTEBOOK, encoding="utf-8")

    def run_builder(self, *args):
        output, errors = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors):
            code = build.main(["--workspace", str(self.workspace), *args])
        return code, output.getvalue() + errors.getvalue()

    def test_check_detects_drift_and_rendering_fixes_it(self):
        code, message = self.run_builder("--check")
        self.assertEqual(code, 1)
        self.assertIn("Generated payloads are stale in: SeedExample.Notebook.", message)
        self.assertEqual(self.notebook.read_text(encoding="utf-8"), NOTEBOOK, "--check never writes")
        self.assertEqual(self.run_builder(), (0, "4 generated block(s); updated SeedExample.Notebook.\n"))
        self.assertEqual(self.run_builder("--check"), (0, "4 generated block(s); up to date.\n"))
        text = self.notebook.read_text(encoding="utf-8")
        self.assertTrue(text.startswith("# Fabric notebook source\n\n# CELL ********************\n\nbefore = 1\n"))
        self.assertIn("# BEGIN GENERATED coiq:contract - scenario/workflows/build_fabric_payloads.py; do not edit\n", text)
        self.assertTrue(text.endswith("# END GENERATED coiq:workflows\nafter = 2\n"))
        self.notebook.write_text(text.replace('"GwmData"', '"Edited"'), encoding="utf-8")
        self.assertEqual(self.run_builder("--check")[0], 1)

    def test_rendering_is_stable_and_binds_the_four_names(self):
        rendered, blocks = build.rewrite(NOTEBOOK, "example")
        self.assertEqual(blocks, ["coiq:contract", "coiq:fixtures", "coiq:knowledge", "coiq:workflows"])
        self.assertEqual(build.rewrite(rendered, "example"), (rendered, blocks))
        for binding in ("\nGWM_CONTRACT = _coiq_json.loads(", "\nGWM_FIXTURES = _coiq_json.loads(",
                        "\nGWM_KNOWLEDGE = _coiq_json.loads(", "\ngwm = _coiq_install()\n"):
            self.assertIn(binding, rendered)
        self.assertNotIn("stale", rendered)

    def test_unknown_blocks_and_unbalanced_markers_are_errors(self):
        for broken, message in (
                ("# BEGIN GENERATED coiq:unknown\n# END GENERATED coiq:unknown\n", "unknown generated block 'coiq:unknown'"),
                ("# BEGIN GENERATED coiq:contract\n", "coiq:contract has no END marker"),
                ("# END GENERATED coiq:contract\n", "coiq:contract ends without its BEGIN marker"),
                ("# BEGIN GENERATED coiq:contract\n# BEGIN GENERATED coiq:fixtures\n",
                 "coiq:fixtures starts inside coiq:contract"),
                ("# BEGIN GENERATED coiq:contract\n# END GENERATED coiq:fixtures\n",
                 "coiq:fixtures ends without its BEGIN marker")):
            self.notebook.write_text(broken, encoding="utf-8")
            for args in (("--check",), ()):
                code, output = self.run_builder(*args)
                self.assertEqual(code, 2, broken)
                self.assertIn(message, output, broken)
                self.assertEqual(self.notebook.read_text(encoding="utf-8"), broken, "a broken notebook is never rewritten")

    def test_the_generated_payload_runs_without_the_repository(self):
        self.run_builder()
        cell = self.notebook.read_text(encoding="utf-8")
        ast.parse(cell, feature_version=(3, 10))
        driver = temporary_directory(self) / "driver.py"
        driver.write_text(cell + (
            "\nimport json\n"
            "tables = gwm.lakehouse.derive_tables(GWM_FIXTURES, GWM_CONTRACT)\n"
            "docs = gwm.knowledge.documents(GWM_KNOWLEDGE)\n"
            "receipts = tables['client_receipts']\n"
            "(terms,) = GWM_FIXTURES['catalogs']['sale_terms']\n"
            "contract = gwm.contracts.Contract(GWM_CONTRACT)\n"
            "print(json.dumps({'counts': {name: len(rows) for name, rows in tables.items()},"
            " 'receipts': [row['receipt_id'] for row in receipts],"
            " 'received': str(gwm.receipts.money_from_outside(receipts, 'CL-1001', 2026)),"
            " 'due': str(gwm.receipts.amount_due(terms)),"
            " 'documents': [doc['files_path'] for doc in docs],"
            " 'read_back': gwm.lakehouse.check_read_back(GWM_CONTRACT, tables, tables),"
            " 'ddl': contract.spark_ddl('client_receipts')}))\n"
        ), encoding="utf-8")
        result = subprocess.run([sys.executable, "-I", "-B", str(driver)], capture_output=True, text=True,
                                cwd=driver.parent, check=False)
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(result.stdout)
        local = derive_tables(fixtures(), contract_document())
        self.assertEqual(report["counts"], {name: len(rows) for name, rows in local.items()})
        self.assertEqual(report["receipts"], [row["receipt_id"] for row in local["client_receipts"]])
        self.assertEqual((report["received"], report["due"]), ("31200000.00", "31200000.00"))
        self.assertEqual(str(amount_due(fixtures()["catalogs"]["sale_terms"][0])), report["due"])
        self.assertEqual(report["documents"], [doc["files_path"] for doc in documents(corpus())])
        self.assertEqual(report["read_back"], [])
        self.assertIn("amount_chf DECIMAL(18,2)", report["ddl"])

    def test_the_knowledge_payload_is_the_gwm_corpus_by_path(self):
        knowledge = build.load_knowledge()
        self.assertEqual(knowledge, corpus())
        self.assertTrue(knowledge)
        self.assertTrue(all(path.startswith("gwm/") and path.endswith(".md") for path in knowledge))
        self.assertNotIn("README", " ".join(knowledge))


class PackageAndFixtureLoaderTests(unittest.TestCase):
    def test_every_package_module_is_embedded_in_dependency_order(self):
        sources = build.package_sources()
        self.assertEqual(list(sources), ["gwm.contracts", "gwm.receipts", "gwm.knowledge", "gwm.lakehouse", "gwm"])
        for name, source in sources.items():
            ast.parse(source, feature_version=(3, 10))
            self.assertNotIn("'''", source, name)

    def test_a_module_missing_from_modules_is_an_error(self):
        package = temporary_directory(self)
        for path in build.PACKAGE.glob("*.py"):
            shutil.copy(path, package)
        (package / "extra.py").write_text("", encoding="utf-8")
        with self.assertRaisesRegex(build.PayloadError, "update MODULES"):
            build.package_sources(package)

    def test_fixtures_load_into_the_gwm_fixtures_shape(self):
        loaded = build.load_fixtures()
        self.assertEqual(sorted(loaded), ["as_of_date", "catalogs", "tables"])
        self.assertEqual(loaded["as_of_date"], "2026-11-11")
        self.assertEqual(sorted(loaded["catalogs"]), ["sale_terms"])

    def test_inconsistent_fixture_files_are_errors(self):
        for files, message in (
                ({"a.json": {"as_of_date": "2026-11-11", "rows": []}}, "neither a table fixture nor a catalog"),
                ({"a.json": {"as_of_date": "2026-11-11", "table": "t", "rows": []},
                  "b.json": {"as_of_date": "2026-11-12", "table": "u", "rows": []}}, "one as_of_date"),
                ({"a.json": {"as_of_date": "2026-11-11", "table": "t", "rows": []},
                  "b.json": {"as_of_date": "2026-11-11", "table": "t", "rows": []}}, "t has another fixture file")):
            directory = temporary_directory(self)
            for name, document in files.items():
                (directory / name).write_text(json.dumps(document), encoding="utf-8")
            with self.assertRaisesRegex(build.PayloadError, message):
                build.load_fixtures(directory)


if __name__ == "__main__":
    unittest.main()
