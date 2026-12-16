"""Static checks of the Fabric item definitions in workspace/ against the GWM table contract.

Nothing here deploys or executes a notebook: the checks parse the .platform files, the
notebooks, the GwmClientMap ontology's TMDL parts and the deployment plan.
"""

import ast
import json
import re
import unittest
from collections import Counter
from uuid import UUID

from _support import ROOT

WORKSPACE = ROOT / "workspace"
ONTOLOGY = WORKSPACE / "GwmClientMap.Ontology"
CONTRACT_FILE = ROOT / "scenario" / "data" / "contracts" / "gwm-tables.v1.json"
ITEMS = {"GwmData": "Lakehouse", "SeedGwm": "Notebook", "BindGwm": "Notebook", "VerifyGwm": "Notebook",
         "GwmClientMap": "Ontology", "GwmBootstrap": "DeploymentPlan"}
PLAN_ORDER = ["GwmData", "SeedGwm", "GwmClientMap", "BindGwm", "VerifyGwm"]
# Each notebook's parameter cell; the runner and the plan pass all but the binder's timeout.
PARAMETERS = {
    "SeedGwm": {"lakehouse_name": "GwmData", "allow_other_workspaces": False},
    "BindGwm": {"lakehouse_name": "GwmData", "ontology_name": "GwmClientMap", "timeout_seconds": 900},
    "VerifyGwm": {"lakehouse_name": "GwmData"},
}
PLAN_PARAMETERS = {
    "SeedGwm": {"lakehouse_name": "GwmData", "allow_other_workspaces": False},
    "BindGwm": {"lakehouse_name": "GwmData", "ontology_name": "GwmClientMap"},
    "VerifyGwm": {"lakehouse_name": "GwmData"},
}
BLOCKS = ["coiq:contract", "coiq:fixtures", "coiq:knowledge", "coiq:workflows"]
NOTICE = "scenario/workflows/build_fabric_payloads.py; do not edit"
GENERATED = re.compile(r"(?ms)^# BEGIN GENERATED .*?^# END GENERATED [^\n]*\n")
# The only payload names and package functions the notebooks' own code may use.
PAYLOAD_NAMES = {"GWM_CONTRACT", "GWM_FIXTURES", "GWM_KNOWLEDGE", "gwm"}
PACKAGE_API = {"gwm.lakehouse.derive_tables", "gwm.lakehouse.check_read_back", "gwm.knowledge.documents"}
GUID = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
MARKER = "annotation BootstrapBinding = gwm-v1"
EXPRESSION = "GwmDataLakehouse"
# Contract type -> ontology data type. Graph in Fabric has no Decimal type (queries return null for Decimal
# properties), and an ontology double property binds a lakehouse decimal column.
TMDL_TYPES = {"string": "string", "integer": "int64", "double": "double", "decimal": "double", "boolean": "boolean",
              "date": "dateTime", "timestamp": "dateTime"}
ENTITIES = {"Client": "crm_clients", "Case": "crm_cases", "Account": "core_accounts", "Payment": "payments_incoming",
            "Organisation": "ref_organisations", "ClientReceipt": "client_receipts"}
# Junction tables back a many-to-many relationship instead of an entity.
JUNCTIONS = {"core_account_holders": "Holds Account"}
# Entity relationship -> (from entity, to entity, the contract column behind it).
SCENARIO_LINKS = {
    "Holds Account": ("Client", "Account", "core_account_holders"),
    "Concerns Client": ("Case", "Client", "crm_cases.client_id"),
    "Received Into Account": ("Payment", "Account", "payments_incoming.account_id"),
    "Sent By Organisation": ("Payment", "Organisation", "payments_incoming.sender_organisation_id"),
    "Transferred From Account": ("Payment", "Account", "payments_incoming.sender_account_id"),
    "Receipt For Client": ("ClientReceipt", "Client", "client_receipts.client_id"),
    "Receipt For Account": ("ClientReceipt", "Account", "client_receipts.account_id"),
    "Receipt For Payment": ("ClientReceipt", "Payment", "client_receipts.payment_id"),
}
RULES = {"ClientAccountsIncludeJointHolders": "joint holder", "MoneyFromOutsideExcludesOwnTransfers": "own transfer",
         "AmountsInChf": "CHF"}


def contract():
    """The GWM table contract's tables by name, in contract order."""
    if not CONTRACT_FILE.is_file():
        raise AssertionError(f"{CONTRACT_FILE.relative_to(ROOT)} is missing: the ontology and notebooks mirror the "
                             "GWM table contract, so it must exist before these checks can run.")
    document = json.loads(CONTRACT_FILE.read_text(encoding="utf-8"))
    return {table["name"]: table for table in document["tables"]}


def key_columns(table):
    return [table["key"]] if isinstance(table["key"], str) else list(table["key"])


def pascal(column):
    return "".join(part.capitalize() for part in column.split("_"))


def tree(text):
    """TMDL as nested (line, children) nodes by tab depth; doc comments and blank lines are dropped."""
    root = ("", [])
    stack = [(-1, root)]
    for line in text.splitlines():
        if not line.strip() or line.strip().startswith("///"):
            continue
        depth = len(line) - len(line.lstrip("\t"))
        node = (line.strip(), [])
        while stack[-1][0] >= depth:
            stack.pop()
        stack[-1][1][1].append(node)
        stack.append((depth, node))
    return root[1]


def value(nodes, keyword):
    found = [line.split(":", 1)[1].strip() for line, _ in nodes if line.startswith(keyword + ":")]
    return found[0] if len(found) == 1 else None


def children(nodes, keyword):
    return [(line[len(keyword) + 1:].strip().strip("'"), inner) for line, inner in nodes if line.startswith(keyword + " ")]


def platforms():
    return {path.parent.name: json.loads(path.read_text(encoding="utf-8")) for path in sorted(WORKSPACE.glob("*/.platform"))}


def read(relative):
    return (ONTOLOGY / relative).read_text(encoding="utf-8")


def ontology():
    """Tables, entities, TOM relationships, entity relationships and rules of GwmClientMap."""
    tables = {}
    for path in sorted((ONTOLOGY / "tables").glob("*.tmdl")):
        ((declaration, body),) = tree(path.read_text(encoding="utf-8"))
        tables[path.stem] = {"declaration": declaration, "lineage": value(body, "lineageTag"),
                             "columns": [(name, value(inner, "dataType"), value(inner, "sourceColumn"))
                                         for name, inner in children(body, "column")],
                             "partitions": children(body, "partition")}
    entities = {}
    for path in sorted((ONTOLOGY / "entities").glob("*.tmdl")):
        ((declaration, body),) = tree(path.read_text(encoding="utf-8"))
        properties = {}
        for name, inner in children(body, "property"):
            (configuration,) = [nodes for line, nodes in inner if line == "backingConfiguration"]
            properties[name] = {"type": value(inner, "dataType"), "lineage": value(inner, "lineageTag"),
                                "column": value(configuration, "valueColumn")}
        entities[path.stem] = {"declaration": declaration, "lineage": value(body, "lineageTag"),
                               "table": value(body, "backingTable"), "key": value(body, "keyProperty"),
                               "properties": properties, "markers": [line for line, _ in body if line == MARKER]}
    relationships = {name: {"from": value(body, "fromColumn"), "to": value(body, "toColumn"),
                            "cardinality": (value(body, "fromCardinality"), value(body, "toCardinality"))}
                     for name, body in children(tree(read("relationships.tmdl")), "relationship")}
    links = []
    for name, body in children(tree(read("entityRelationships.tmdl")), "entityRelationship"):
        (configuration,) = [nodes for line, nodes in body if line == "backingConfiguration"]
        links.append({"name": name, "lineage": value(body, "lineageTag"), "from": value(body, "fromEntity"),
                      "to": value(body, "toEntity"), "type": value(configuration, "type") or "relationship",
                      "relationship": value(configuration, "relationship"), "table": value(configuration, "table"),
                      "from_relationship": value(configuration, "fromRelationship"),
                      "to_relationship": value(configuration, "toRelationship")})
    rules = {}
    for path in sorted((ONTOLOGY / "rules").glob("*.tmdl")):
        ((declaration, body),) = tree(path.read_text(encoding="utf-8"))
        rules[path.stem] = {"declaration": declaration, "statement": value(body, "statement"),
                            "lineage": value(body, "lineageTag"),
                            "entities": {name: [prop for prop, _ in children(inner, "ruleReferencedProperty")]
                                         for name, inner in children(body, "ruleReferencedEntity")},
                            "relationships": [name for name, _ in children(body, "ruleReferencedRelationship")]}
    return tables, entities, relationships, links, rules


def notebook_source(name):
    return (WORKSPACE / f"{name}.Notebook" / "notebook-content.py").read_text(encoding="utf-8")


def cells(source):
    """The code cells after the parameters cell, which is cells(source)[0]."""
    return [chunk.split("# METADATA ********************")[0]
            for chunk in re.split(r"(?m)^# (?:PARAMETERS )?CELL \*+$", source)[1:]]


def literal_assignments(code):
    """Top-level `name = literal` assignments of some code, in order."""
    found = {}
    for node in ast.parse(code).body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            try:
                found[node.targets[0].id] = ast.literal_eval(node.value)
            except ValueError:
                continue
    return found


def plan_groups():
    """[(group, logical ID, dependencies, executed logical ID, job parameters)] from the plan, in order."""
    plan = (WORKSPACE / "GwmBootstrap.DeploymentPlan" / "plan.yml").read_text(encoding="utf-8")
    groups = []
    for block in re.split(r"(?m)^  - name: ", plan)[1:]:
        name, _, body = block.partition("\n")
        logical = re.findall(r"(?m)^    logicalId: (\S+)$", body)
        executed = re.findall(r"(?m)^          type: Execute\n          logicalId: (\S+)$", body)
        parameters = {}
        for key, raw in re.findall(r"(?m)^            - name: (\S+)\n              value: (.+)$", body):
            parameters[key] = {"true": True, "false": False}.get(raw.strip(), raw.strip())
        groups.append((name.strip(), logical, re.findall(r"(?m)^      - groupName: (\S+)$", body), executed, parameters))
    return plan, groups


class WorkspaceItemTests(unittest.TestCase):
    def test_the_workspace_holds_exactly_the_gwm_items(self):
        expected = sorted(f"{name}.{kind}" for name, kind in ITEMS.items())
        self.assertEqual(sorted(path.name for path in WORKSPACE.iterdir() if path.is_dir()), expected)
        self.assertEqual(sorted(platforms()), expected)

    def test_platform_identities_are_unique_and_match_their_folders(self):
        items = platforms()
        logical = [data["config"]["logicalId"] for data in items.values()]
        self.assertEqual(len(set(logical)), len(logical))
        for folder, data in items.items():
            self.assertEqual(folder, f"{data['metadata']['displayName']}.{data['metadata']['type']}")
            self.assertLessEqual(len(data["metadata"]["description"]), 256, folder)
            self.assertEqual(data["config"]["version"], "2.0", folder)
            self.assertNotEqual(UUID(data["config"]["logicalId"]).int, 0, folder)

    def test_the_plan_runs_seed_bind_and_verify_in_order(self):
        ids = {data["metadata"]["displayName"]: data["config"]["logicalId"] for data in platforms().values()}
        plan, groups = plan_groups()
        self.assertTrue(plan.startswith("$schema: https://developer.microsoft.com/json-schemas/fabric/item/deploymentPlan/"))
        self.assertEqual([name for name, *_ in groups], PLAN_ORDER)
        for index, (name, logical, dependencies, executed, parameters) in enumerate(groups):
            self.assertEqual(logical, [ids[name]], name)
            self.assertEqual(dependencies, PLAN_ORDER[index - 1:index], name)
            self.assertEqual(executed, [ids[name]] if name in PLAN_PARAMETERS else [], name)
            self.assertEqual(parameters, PLAN_PARAMETERS.get(name, {}), name)

    def test_plan_parameters_match_the_notebook_parameter_cells(self):
        _, groups = plan_groups()
        for name, *_, parameters in groups:
            if name not in PARAMETERS:
                continue
            defaults = literal_assignments(cells(notebook_source(name))[0])
            for key, passed in parameters.items():
                self.assertIs(type(defaults[key]), type(passed), f"{name}.{key}")

    def test_the_lakehouse_uses_schemas(self):
        metadata = json.loads((WORKSPACE / "GwmData.Lakehouse" / "lakehouse.metadata.json").read_text(encoding="utf-8"))
        self.assertEqual(metadata, {"defaultSchema": "dbo"})


class NotebookTests(unittest.TestCase):
    def test_every_notebook_parses_cell_by_cell(self):
        for name in PARAMETERS:
            source = notebook_source(name)
            self.assertTrue(source.startswith("# Fabric notebook source\n"), name)
            ast.parse(source, feature_version=(3, 10))
            for index, cell in enumerate(cells(source)):
                ast.parse(cell, filename=f"{name} cell {index}", feature_version=(3, 10))

    def test_parameter_cells_hold_only_the_parameters_and_their_defaults(self):
        for name, expected in PARAMETERS.items():
            cell = cells(notebook_source(name))[0]
            self.assertTrue(all(isinstance(node, ast.Assign) for node in ast.parse(cell).body), name)
            self.assertEqual(literal_assignments(cell), expected, name)
            self.assertEqual(list(literal_assignments(cell).items()), list(expected.items()), name)

    def test_notebooks_attach_no_lakehouse_or_environment(self):
        for name in PARAMETERS:
            header = notebook_source(name).split("# MARKDOWN ********************")[0]
            meta = json.loads("\n".join(line[len("# META "):] for line in header.splitlines() if line.startswith("# META ")))
            self.assertEqual(meta, {"kernel_info": {"name": "synapse_pyspark"}, "dependencies": {}}, name)

    def test_generated_blocks_are_balanced_and_fill_one_payload_cell(self):
        for name in PARAMETERS:
            source = notebook_source(name)
            markers = re.findall(r"(?m)^# (BEGIN|END) GENERATED (\S+)(.*)$", source)
            if name == "BindGwm":
                self.assertEqual(markers, [], name)
                continue
            expected = [entry for block in BLOCKS for entry in (("BEGIN", block, f" - {NOTICE}"), ("END", block, ""))]
            self.assertEqual(markers, expected, name)
            payload = cells(source)[1]
            self.assertTrue(payload.lstrip().startswith(f"# BEGIN GENERATED {BLOCKS[0]} - {NOTICE}\n"), name)
            self.assertEqual(GENERATED.sub("", payload).strip(), "", f"{name}: the payload cell holds only generated blocks")

    def test_notebook_code_uses_only_the_contracted_payload(self):
        for name in ("SeedGwm", "VerifyGwm"):
            code = GENERATED.sub("", notebook_source(name))
            tree_ = ast.parse(code)
            chains, roots = set(), []
            for node in ast.walk(tree_):
                if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Attribute) \
                        and isinstance(node.value.value, ast.Name) and node.value.value.id == "gwm":
                    chains.add(f"gwm.{node.value.attr}.{node.attr}")
                    roots.append(node.value.value)
            self.assertEqual(chains, PACKAGE_API, name)
            used = {node.id for node in ast.walk(tree_) if isinstance(node, ast.Name)}
            self.assertEqual({word for word in used if word.isupper() and word.startswith("GWM_")}, PAYLOAD_NAMES - {"gwm"}, name)
            bare = [node for node in ast.walk(tree_) if isinstance(node, ast.Name) and node.id == "gwm"]
            self.assertEqual(len(bare), len(roots), f"{name} uses gwm only through the contracted functions")
            for retired in ("onboarding", "ONBOARDING_CONTRACT", "NORTHSTAR", "Northstar"):
                self.assertNotIn(retired, code, name)

    def test_notebooks_hold_no_deployment_ids(self):
        for name in PARAMETERS:
            found = set(GUID.findall(GENERATED.sub("", notebook_source(name))))
            if name == "BindGwm":
                constants = literal_assignments(cells(notebook_source(name))[1])
                expected = {platforms()["GwmClientMap.Ontology"]["config"]["logicalId"], constants["source_lineage_tag"]}
                self.assertEqual(found, expected, name)
            else:
                self.assertEqual(found, set(), name)


class OntologyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.contract = contract()
        cls.tables, cls.entities, cls.relationships, cls.links, cls.rules = ontology()

    def test_the_model_references_every_part(self):
        model = read("model.tmdl")
        for keyword, names in (("table", self.tables), ("entity", self.entities), ("rule", self.rules)):
            self.assertEqual(sorted(re.findall(rf"(?m)^ref {keyword} (\S+)$", model)), sorted(names), keyword)
        self.assertIn("ref namespace default", model.splitlines())
        self.assertEqual(read("namespaces/default.tmdl"), "namespace default\n\tlineageTag: default\n")
        self.assertEqual(read("database.tmdl"), "database\n\tcompatibilityLevel: 1000000\n")
        platform = json.loads(read(".platform"))
        self.assertEqual((platform["metadata"]["type"], platform["metadata"]["displayName"]), ("Ontology", "GwmClientMap"))

    def test_the_repository_ontology_is_unbound(self):
        self.assertFalse((ONTOLOGY / "expressions.tmdl").exists(), "the source expression is target-local (BindGwm)")
        for name, table in self.tables.items():
            self.assertEqual(table["partitions"], [], f"{name}: bindings are target-local, written by BindGwm")
            self.assertNotIn("ONT_", read(f"tables/{name}.tmdl"), name)

    def test_tables_mirror_the_contract_column_for_column(self):
        self.assertEqual(sorted(self.tables), sorted(self.contract))
        for name, table in self.tables.items():
            self.assertEqual(table["declaration"], f"table {name}")
            expected = [(column["name"], TMDL_TYPES[column["type"]], column["name"]) for column in self.contract[name]["columns"]]
            self.assertEqual(table["columns"], expected, name)

    def test_every_contract_type_has_an_ontology_type(self):
        kinds = {column["type"] for table in self.contract.values() for column in table["columns"]}
        self.assertLessEqual(kinds, set(TMDL_TYPES))

    def test_entities_bind_their_tables_column_for_column(self):
        self.assertEqual({name: entity["table"] for name, entity in self.entities.items()}, ENTITIES)
        for name, entity in self.entities.items():
            table = self.contract[entity["table"]]
            self.assertEqual(entity["declaration"], f"entity {name}")
            self.assertEqual(entity["markers"], [MARKER], name)
            expected = {pascal(column["name"]): (TMDL_TYPES[column["type"]], f"{table['name']}.{column['name']}")
                        for column in table["columns"]}
            self.assertEqual(list(entity["properties"]), list(expected), name)
            self.assertEqual({prop: (details["type"], details["column"]) for prop, details in entity["properties"].items()},
                             expected, name)
            self.assertEqual(key_columns(table), [entity["properties"][entity["key"]]["column"].split(".", 1)[1]], name)

    def test_every_table_backs_one_entity_or_one_relationship(self):
        backing = [entity["table"] for entity in self.entities.values()]
        junctions = [link["table"] for link in self.links if link["type"] == "table"]
        self.assertEqual(sorted(backing + junctions), sorted(self.tables))
        self.assertEqual({link["table"]: link["name"] for link in self.links if link["type"] == "table"}, JUNCTIONS)
        for junction in junctions:
            self.assertGreater(len(key_columns(self.contract[junction])), 1, f"{junction} needs no entity key")

    def test_shared_property_names_share_a_data_type(self):
        # Fabric allows a property name on several entity types only with one data type.
        types = {}
        for entity in self.entities.values():
            for prop, details in entity["properties"].items():
                types.setdefault(prop, set()).add(details["type"])
        self.assertEqual({prop: kinds for prop, kinds in types.items() if len(kinds) > 1}, {})
        self.assertNotIn("decimal", {kind for kinds in types.values() for kind in kinds}, "graph has no Decimal type")
        self.assertEqual(types["AmountChf"], {"double"})

    def test_relationships_follow_contract_references(self):
        references = {f"{name}.{column['name']}": column["references"] for name, table in self.contract.items()
                      for column in table["columns"] if column.get("references")}
        for name, relationship in self.relationships.items():
            self.assertEqual(name, relationship["from"].replace(".", "_"), "relationships are named after their column")
            self.assertEqual(references.get(relationship["from"]), relationship["to"], name)
            self.assertEqual(relationship["cardinality"], ("many", "one"), name)

    def test_entity_relationships_match_their_backing(self):
        by_table = {entity["table"]: name for name, entity in self.entities.items()}
        names = [link["name"] for link in self.links]
        self.assertEqual(len(set(names)), len(names), "duplicate relationship names break natural-language queries")
        used = []
        for link in self.links:
            if link["type"] == "relationship":
                backing = self.relationships[link["relationship"]]
                self.assertEqual((link["from"], link["to"]),
                                 (by_table[backing["from"].split(".")[0]], by_table[backing["to"].split(".")[0]]), link["name"])
                used.append(link["relationship"])
                continue
            self.assertEqual(link["type"], "table", link["name"])
            self.assertIsNone(link["relationship"], link["name"])
            for entity, relationship in ((link["from"], link["from_relationship"]), (link["to"], link["to_relationship"])):
                backing = self.relationships[relationship]
                self.assertEqual(backing["from"].split(".")[0], link["table"], link["name"])
                self.assertEqual(backing["to"].split(".")[0], self.entities[entity]["table"], link["name"])
                used.append(relationship)
        self.assertEqual(sorted(used), sorted(self.relationships), "every TOM relationship backs one entity relationship")

    def test_the_scenario_relationships_are_modeled(self):
        found = {}
        for link in self.links:
            backing = link["table"] if link["type"] == "table" else self.relationships[link["relationship"]]["from"]
            found[link["name"]] = (link["from"], link["to"], backing)
        self.assertEqual(found, SCENARIO_LINKS)

    def test_rules_state_the_three_receipt_definitions(self):
        self.assertEqual(sorted(self.rules), sorted(RULES))
        names = {link["name"] for link in self.links}
        for name, rule in self.rules.items():
            self.assertEqual(rule["declaration"], f"rule {name}")
            self.assertTrue(rule["statement"] and len(rule["statement"]) <= 4000, name)
            self.assertNotIn(":", rule["statement"], f"{name}: a colon would end the statement keyword")
            self.assertIn(RULES[name], rule["statement"], name)
            self.assertTrue(rule["entities"], name)
            for entity, properties in rule["entities"].items():
                self.assertIn(entity, self.entities, name)
                self.assertTrue(1 <= len(properties) <= 10, (name, entity))
                self.assertLessEqual(set(properties), set(self.entities[entity]["properties"]), (name, entity))
            self.assertLessEqual(set(rule["relationships"]), names, name)

    def test_lineage_tags_are_unique(self):
        tags = [table["lineage"] for table in self.tables.values()]
        tags += [entity["lineage"] for entity in self.entities.values()]
        tags += [prop["lineage"] for entity in self.entities.values() for prop in entity["properties"].values()]
        tags += [link["lineage"] for link in self.links] + [rule["lineage"] for rule in self.rules.values()]
        tags.append(literal_assignments(cells(notebook_source("BindGwm"))[1])["source_lineage_tag"])
        self.assertNotIn(None, tags)
        self.assertEqual([tag for tag, count in Counter(tags).items() if count > 1], [])
        for tag in tags:
            UUID(tag)

    def test_the_binder_targets_exactly_this_ontology(self):
        binder = literal_assignments(cells(notebook_source("BindGwm"))[1])
        self.assertEqual(binder["ontology_logical_id"], json.loads(read(".platform"))["config"]["logicalId"])
        self.assertEqual(list(binder["table_names"]), list(self.contract))
        self.assertEqual(sorted(binder["entity_names"]), sorted(self.entities))
        self.assertEqual(binder["binding_marker"], MARKER)
        self.assertEqual(binder["expression_name"], EXPRESSION)
        self.assertEqual(len(binder["entity_names"]) + len(JUNCTIONS), len(binder["table_names"]))


if __name__ == "__main__":
    unittest.main()
