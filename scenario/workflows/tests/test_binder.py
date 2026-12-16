"""BindGwm, run locally on the repository's GwmClientMap parts against stand-ins for Fabric.

The notebook's cells run with stand-ins for notebookutils and requests; nothing calls Fabric. The
stored forms replay what Fabric returned for the same binder in DEV (October 2026): CRLF line
endings; the SQL endpoint expression rewritten to ALM tokens naming the pinned lakehouse, with all
ONT_* pins kept; only ONT_PinnedAtUtc kept with the OneLake expression an earlier binder wrote.
"""

import base64
import contextlib
import io
import json
import re
import sys
import types
import unittest
from unittest import mock

from _support import ROOT

WORKSPACE = ROOT / "workspace"
NOTEBOOK = WORKSPACE / "BindGwm.Notebook" / "notebook-content.py"
ONTOLOGY = WORKSPACE / "GwmClientMap.Ontology"
WORKSPACE_ID = "11111111-1111-4111-8111-111111111111"
LAKEHOUSE_ID = "22222222-2222-4222-8222-222222222222"
OTHER_ID = "33333333-3333-4333-8333-333333333333"
SQL_ID = "44444444-4444-4444-8444-444444444444"
ONTOLOGY_ID = "55555555-5555-4555-8555-555555555555"
OPERATION_ID = "66666666-6666-4666-8666-666666666666"
SQL_HOST = "example-endpoint.datawarehouse.fabric.microsoft.com"
PINS = ("ONT_WorkspaceId", "ONT_ItemId", "ONT_ItemKind", "ONT_ItemName", "ONT_WorkspaceName", "ONT_SqlEndpoint",
        "ONT_SqlDatabase", "ONT_PinnedAtUtc")
LAKEHOUSE = {"workspaceId": WORKSPACE_ID, "id": LAKEHOUSE_ID, "type": "Lakehouse", "displayName": "GwmData",
             "properties": {"defaultSchema": "dbo",
                            "sqlEndpointProperties": {"connectionString": SQL_HOST, "id": SQL_ID,
                                                      "provisioningStatus": "Success"}}}


def cells():
    source = NOTEBOOK.read_text(encoding="utf-8")
    return [chunk.split("# METADATA ********************")[0]
            for chunk in re.split(r"(?m)^# (?:PARAMETERS )?CELL \*+$", source)[1:]]


def fakes(fabric=None):
    context = {"currentWorkspaceId": WORKSPACE_ID, "currentWorkspaceName": "gwm-dev"}
    notebookutils = types.SimpleNamespace(runtime=types.SimpleNamespace(context=context),
                                          credentials=types.SimpleNamespace(getToken=lambda audience: "user-token"))
    requests = types.ModuleType("requests")
    if fabric:
        requests.request = fabric.request
    return {"notebookutils": notebookutils, "requests": requests}


def binder():
    """The binder's parameter and helper cells, executed without its Fabric calls."""
    namespace = {"__name__": "binder"}
    with mock.patch.dict(sys.modules, fakes()):
        for index, cell in enumerate(cells()[:2]):
            exec(compile(cell, f"BindGwm cell {index}", "exec"), namespace)
    return namespace


def encode(path, text):
    return {"path": path, "payload": base64.b64encode(text.encode("utf-8")).decode("ascii"), "payloadType": "InlineBase64"}


def text_of(parts, path):
    return base64.b64decode(parts[path]["payload"]).decode("utf-8")


def repository_parts():
    return {path.relative_to(ONTOLOGY).as_posix(): encode(path.relative_to(ONTOLOGY).as_posix(), path.read_text(encoding="utf-8"))
            for path in sorted(ONTOLOGY.rglob("*")) if path.is_file()}


def alm(workspace=WORKSPACE_ID, lakehouse=LAKEHOUSE_ID):
    return f'Sql.Database("ONT_ALM_SQL_ENDPOINT", "ONT_ALM_SQL_DATABASE-Lakehouse:{workspace}:{lakehouse}")'


def stored(parts, keep_pins=True):
    """The definition as Get Definition returns it: CRLF, ALM tokens and the pins Fabric kept."""
    result = {}
    for path in parts:
        text = text_of(parts, path)
        if path.startswith("tables/") and not keep_pins:
            text = re.sub(r"(?m)^\t\tannotation ONT_(?!PinnedAtUtc)\w+ = [^\n]*\n\n?", "", text)
        if path == "expressions.tmdl":
            text = text.replace(f'Sql.Database("{SQL_HOST}", "{SQL_ID}")', alm())
        result[path] = encode(path, text.replace("\r\n", "\n").replace("\n", "\r\n"))
    return result


def replace_text(parts, path, old, new):
    text = text_of(parts, path)
    assert old in text, (path, old)
    return dict(parts, **{path: encode(path, text.replace(old, new))})


def pins(text):
    return dict(re.findall(r"(?m)^\t\tannotation (ONT_\w+) = (.*?)\r?$", text))


class Response:
    def __init__(self, status_code, body=None, headers=None):
        self.status_code = status_code
        self.headers = headers or {}
        self.body = body
        self.text = "" if body is None else json.dumps(body)

    def json(self):
        return self.body


class FakeFabric:
    """The Fabric REST API as BindGwm uses it, over one workspace's items and ontology definition."""

    def __init__(self, parts, logical_id=None, generation=2, refresh=None, keep_rules=True):
        self.parts = dict(parts)
        self.item = {"id": ONTOLOGY_ID, "type": "Ontology", "workspaceId": WORKSPACE_ID, "displayName": "GwmClientMap",
                     "logicalId": logical_id or json.loads(text_of(parts, ".platform"))["config"]["logicalId"],
                     "properties": {"generation": generation}}
        self.items = [{"id": LAKEHOUSE_ID, "type": "Lakehouse", "displayName": "GwmData", "workspaceId": WORKSPACE_ID},
                      dict(self.item)]
        self.refresh = refresh or {}
        self.keep_rules = keep_rules
        self.calls, self.updates, self.refreshes, self.edits = [], [], [], []
        self.throttle = 0
        self.operation = None

    def request(self, method, url, headers=None, timeout=None, allow_redirects=None, params=None, json=None):
        assert url.startswith("https://api.fabric.microsoft.com/v1/") and headers == {"Authorization": "Bearer user-token"}
        assert allow_redirects is False and 0 < timeout <= 30
        path = url[len("https://api.fabric.microsoft.com"):]
        self.calls.append((method, path))
        if self.throttle:
            self.throttle -= 1
            return Response(429, {"errorCode": "TooManyRequests"}, {"Retry-After": "0"})
        workspace = f"/v1/workspaces/{WORKSPACE_ID}"
        if (method, path) == ("GET", f"{workspace}/items"):
            return Response(200, {"value": [item for item in self.items if item["type"] == params["type"]]})
        if (method, path) == ("GET", f"{workspace}/ontologies/{ONTOLOGY_ID}"):
            return Response(200, self.item)
        if (method, path) == ("POST", f"{workspace}/ontologies/{ONTOLOGY_ID}/getDefinition"):
            if self.edits:
                self.parts = self.edits.pop(0)(self.parts)
            return Response(200, {"definition": {"parts": list(self.parts.values())}})
        if (method, path) == ("GET", f"{workspace}/lakehouses/{LAKEHOUSE_ID}"):
            return Response(200, LAKEHOUSE)
        if (method, path) == ("POST", f"{workspace}/sqlEndpoints/{SQL_ID}/refreshMetadata"):
            self.refreshes.append(json)
            results = [{"tableName": f"dbo.{name}", "status": self.refresh.get(name, "Success")}
                       for name in json["tables"][0]["tableNames"]]
            return self.accepted({"value": results})
        if (method, path) == ("POST", f"{workspace}/ontologies/{ONTOLOGY_ID}/updateDefinition"):
            parts = {part["path"]: part for part in json["definition"]["parts"]}
            self.updates.append(parts)
            self.parts = {path: part for path, part in stored(parts).items()
                          if self.keep_rules or not path.startswith("rules/")}
            return self.accepted(None)
        if (method, path) == ("GET", f"/v1/operations/{OPERATION_ID}"):
            return Response(200, {"status": "Succeeded"})
        if (method, path) == ("GET", f"/v1/operations/{OPERATION_ID}/result"):
            return Response(200, self.operation)
        raise AssertionError(f"unexpected Fabric call {method} {path}")

    def accepted(self, result):
        self.operation = result
        return Response(202, None, {"x-ms-operation-id": OPERATION_ID, "Retry-After": "0"})


def run(fabric):
    """Every cell of BindGwm against `fabric`; returns the printed output."""
    namespace, output = {"__name__": "binder"}, io.StringIO()
    with mock.patch.dict(sys.modules, fakes(fabric)), mock.patch("time.sleep"), contextlib.redirect_stdout(output):
        for index, cell in enumerate(cells()):
            exec(compile(cell, f"BindGwm cell {index}", "exec"), namespace)
    return output.getvalue()


class BindingCheck(unittest.TestCase):
    binder = binder()

    def bind(self, parts):
        return self.binder["bound_definition"](parts, LAKEHOUSE, "gwm-dev")

    def assert_bound_to(self, parts, lakehouse_id=LAKEHOUSE_ID, sql_id=SQL_ID):
        expression = text_of(parts, "expressions.tmdl")
        self.assertIn(f"expression {self.binder['expression_name']} =", expression)
        self.assertIn(f'database = Sql.Database("{SQL_HOST}", "{sql_id}")', expression)
        self.assertNotIn("AzureStorage", expression)
        self.assertIn(f"lineageTag: {self.binder['source_lineage_tag']}", expression)
        for table in self.binder["table_names"]:
            text = text_of(parts, f"tables/{table}.tmdl").replace("\r\n", "\n")
            self.assertIn(f"\tpartition {table} = entity\n\t\tmode: directLake\n", text)
            self.assertIn(f"\t\t\tentityName: {table}\n\t\t\tschemaName: dbo\n", text)
            self.assertIn(f"\t\t\texpressionSource: {self.binder['expression_name']}", text)
            values = pins(text)
            self.assertEqual(sorted(values), sorted(PINS), table)
            self.assertEqual((values["ONT_WorkspaceId"], values["ONT_ItemId"], values["ONT_ItemKind"]),
                             (WORKSPACE_ID, lakehouse_id, "Lakehouse"), table)
            self.assertEqual((values["ONT_ItemName"], values["ONT_SqlDatabase"]), ("GwmData", "GwmData"), table)


class BindingTests(BindingCheck):
    def test_a_first_bind_reads_the_sql_endpoint_and_pins_every_table(self):
        original = repository_parts()
        bound = self.bind(original)
        self.assert_bound_to(bound)
        self.assertIn("core_account_holders", self.binder["table_names"], "the holds junction is bound too")
        unrelated = [path for path in original if not path.startswith("tables/")]
        self.assertEqual({path: bound[path] for path in unrelated}, {path: original[path] for path in unrelated})
        self.assertEqual(self.bind(bound), bound)

    def test_the_stored_binding_with_its_pins_is_current(self):
        kept = stored(self.bind(repository_parts()))
        self.assertEqual(sorted(pins(text_of(kept, "tables/client_receipts.tmdl"))), sorted(PINS))
        self.assertIn(alm(), text_of(kept, "expressions.tmdl"))
        self.assertEqual(self.bind(kept), kept)

    def test_dropped_pins_fail_the_read_back(self):
        # Pins the graph cannot do without: a stored binding that lost them is rewritten, so the binder's
        # read-back check raises instead of reporting the ontology bound.
        dropped = stored(self.bind(repository_parts()), keep_pins=False)
        self.assertNotEqual(self.bind(dropped), dropped)

    def test_an_earlier_onelake_binding_is_replaced_by_the_sql_endpoint(self):
        tag = self.binder["source_lineage_tag"]
        onelake = (f"expression {self.binder['expression_name']} =\n\t\tlet\n\t\t\tSource = AzureStorage.DataLake("
                   f'"https://onelake.dfs.fabric.microsoft.com/{WORKSPACE_ID}/{LAKEHOUSE_ID}", [HierarchicalNavigation=true])\n'
                   f"\t\tin\n\t\t\tSource\n\tlineageTag: {tag}\n")
        legacy = stored(dict(self.bind(repository_parts()), **{"expressions.tmdl": encode("expressions.tmdl", onelake)}),
                        keep_pins=False)
        self.assertEqual(sorted(pins(text_of(legacy, "tables/payments_incoming.tmdl"))), ["ONT_PinnedAtUtc"])
        self.assert_bound_to(self.bind(legacy))

    def test_another_target_is_rebound(self):
        bound = self.bind(repository_parts())
        self.assert_bound_to(self.bind(replace_text(bound, "expressions.tmdl", SQL_ID, OTHER_ID)))
        kept = stored(bound)
        moved = replace_text(kept, "expressions.tmdl", alm(), alm(lakehouse=OTHER_ID))
        moved = replace_text(moved, "tables/core_accounts.tmdl", f"ONT_ItemId = {LAKEHOUSE_ID}", f"ONT_ItemId = {OTHER_ID}")
        self.assert_bound_to(self.bind(moved))

    def test_custom_sources_and_partitions_are_refused(self):
        kept = stored(self.bind(repository_parts()))
        for old, new in ((alm(), 'Odbc.DataSource("dsn=x")'), ("\t\t\tdatabase\r\n", "\t\t\tSource\r\n"),
                         ("ONT_ALM_SQL_DATABASE-Lakehouse:", "ONT_ALM_SQL_DATABASE-Warehouse:")):
            with self.subTest(new=new), self.assertRaisesRegex(ValueError, "custom source connector"):
                self.bind(replace_text(kept, "expressions.tmdl", old, new))
        with self.assertRaisesRegex(ValueError, "Unexpected expressionSource"):
            self.bind(replace_text(kept, "tables/crm_cases.tmdl", "expressionSource: GwmDataLakehouse",
                                   "expressionSource: OtherSource"))
        with self.assertRaisesRegex(ValueError, "custom partitions"):
            self.bind(replace_text(kept, "tables/crm_cases.tmdl", "partition crm_cases = entity", "partition custom = entity"))

    def test_every_entity_needs_the_binding_marker(self):
        unmarked = replace_text(repository_parts(), "entities/ClientReceipt.tmdl", "\tannotation BootstrapBinding = gwm-v1\n", "")
        with self.assertRaisesRegex(ValueError, "ClientReceipt entity is missing its gwm-v1 binding marker"):
            self.bind(unmarked)

    def test_a_lakehouse_in_another_workspace_is_refused(self):
        with self.assertRaisesRegex(ValueError, "outside the current workspace"):
            self.binder["bound_definition"](repository_parts(), dict(LAKEHOUSE, workspaceId=OTHER_ID), "gwm-dev")


class RunTests(BindingCheck):
    def test_a_run_refreshes_the_tables_then_binds_and_verifies_the_ontology(self):
        fabric = FakeFabric(repository_parts())
        output = run(fabric)
        self.assertEqual(len(fabric.refreshes), 1)
        self.assertEqual({key: fabric.refreshes[0][key] for key in ("recreateTables", "tables")},
                         {"recreateTables": False, "tables": [{"schema": "dbo", "tableNames": list(self.binder["table_names"])}]})
        self.assertEqual(len(fabric.updates), 1)
        self.assert_bound_to(fabric.updates[0])
        self.assertIn("Bound GwmClientMap.", output)
        self.assertIn(f"Lakehouse GUID: {LAKEHOUSE_ID}\nOntology GUID: {ONTOLOGY_ID}\n", output)
        refreshed = fabric.calls.index(("POST", f"/v1/workspaces/{WORKSPACE_ID}/sqlEndpoints/{SQL_ID}/refreshMetadata"))
        updated = fabric.calls.index(("POST", f"/v1/workspaces/{WORKSPACE_ID}/ontologies/{ONTOLOGY_ID}/updateDefinition"))
        self.assertLess(refreshed, updated, "the SQL metadata is ready before the ontology binds to it")

    def test_a_rerun_leaves_a_bound_ontology_untouched(self):
        fabric = FakeFabric(stored(self.bind(repository_parts())))
        self.assertIn("GwmClientMap is already bound to the current workspace's lakehouse.", run(fabric))
        self.assertEqual(fabric.updates, [])

    def test_throttling_is_retried(self):
        fabric = FakeFabric(repository_parts())
        fabric.throttle = 2
        run(fabric)
        self.assertEqual(fabric.calls[0], fabric.calls[2])
        self.assertEqual(len(fabric.updates), 1)

    def test_only_the_reviewed_new_experience_ontology_is_bound(self):
        for fabric in (FakeFabric(repository_parts(), logical_id=LAKEHOUSE_ID), FakeFabric(repository_parts(), generation=1)):
            with self.subTest(item=fabric.item), self.assertRaisesRegex(ValueError, "new-experience GwmClientMap"):
                run(fabric)
            self.assertEqual(fabric.updates, [])

    def test_each_name_resolves_to_one_item_of_the_current_workspace(self):
        fabric = FakeFabric(repository_parts())
        fabric.items.append(dict(fabric.items[0], id=OTHER_ID))
        with self.assertRaisesRegex(ValueError, "Expected one Lakehouse named GwmData"):
            run(fabric)
        self.assertEqual(fabric.updates, [])

    def test_a_failed_table_refresh_stops_the_run(self):
        fabric = FakeFabric(repository_parts(), refresh={"client_receipts": "Failure"})
        with self.assertRaisesRegex(RuntimeError, "SQL metadata is not ready for dbo.client_receipts"):
            run(fabric)
        self.assertEqual(fabric.updates, [])

    def test_a_concurrent_edit_stops_the_update(self):
        fabric = FakeFabric(repository_parts())
        fabric.edits = [lambda parts: parts, lambda parts: replace_text(parts, "rules/AmountsInChf.tmdl", "Every", "Each")]
        with self.assertRaisesRegex(RuntimeError, "changed during binding"):
            run(fabric)
        self.assertEqual(fabric.updates, [])

    def test_an_update_that_loses_the_rules_fails(self):
        fabric = FakeFabric(repository_parts(), keep_rules=False)
        with self.assertRaisesRegex(RuntimeError, "changed its business rules"):
            run(fabric)


if __name__ == "__main__":
    unittest.main()
