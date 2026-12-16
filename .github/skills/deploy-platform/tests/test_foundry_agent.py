import contextlib
import io
import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import foundry_agent as foundry  # noqa: E402

REPO = Path(__file__).resolve().parents[4]
VALUES = {
    "agent_display_name": "GWM assistant – with IQ", "agent_model_deployment": "agent", "agent_reasoning_effort": "low",
    "knowledge_base_mcp_endpoint": "https://srch.search.windows.net/knowledgebases/gwm-knowledge/mcp?api-version=v1",
    "knowledge_base_connection": "gwm-knowledge-mcp",
    "public_context_mcp_endpoint": "https://srch.search.windows.net/knowledgebases/demo-public-context/mcp?api-version=v1",
    "public_context_connection": "public-context-mcp",
    "fabric_iq_mcp_endpoint": "https://api.fabric.microsoft.com/v1/mcp/dataPlane/workspaces/w/items/o/ontologyEndpoint",
    "fabric_iq_connection": "fabric-iq-gwm",
    "work_iq_mail_mcp_endpoint": "https://workiq.svc.cloud.microsoft/mcp",
    "work_iq_mail_connection": "work-iq",
}


class FoundryAgentTests(unittest.TestCase):
    def copy(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        shutil.copytree(REPO / "agents", root / "agents")
        return root

    def test_the_reviewed_definitions_render_complete_agent_versions(self):
        tools = {}
        for variant, source in foundry.VARIANTS.items():
            body = foundry.render(REPO / source, VALUES, variant)
            self.assertEqual(set(body), {"description", "definition", "metadata"})
            definition = body["definition"]
            self.assertEqual((definition["kind"], definition["model"], definition["reasoning"]),
                             ("prompt", "agent", {"effort": "low"}))
            self.assertEqual(definition["instructions"], (REPO / source / "instructions.md").read_text(encoding="utf-8"))
            self.assertEqual(body["description"], "GWM assistant – with IQ")
            self.assertEqual(body["metadata"], {foundry.DIGEST_KEY: foundry.digest(body), "source": source.split("/")[1],
                                                "variant": variant})
            # Tools authenticate through their connections: no headers and no per-request inputs.
            self.assertEqual([set(tool) for tool in definition["tools"]],
                             [foundry.TOOL_KEYS] * len(definition["tools"]))
            self.assertNotIn("structured_inputs", definition)
            self.assertNotIn("{{", json.dumps(body))
            tools[variant] = {tool["server_label"]: (tool["allowed_tools"], tool["project_connection_id"])
                              for tool in definition["tools"]}
            for tool in definition["tools"]:
                self.assertEqual((tool["type"], tool["require_approval"]), ("mcp", "never"))
                self.assertLessEqual(len(tool["server_description"]), 1024)
        self.assertEqual(tools["with_iq"], {
            "fabric_iq_client_map": (["ask_ontology"], "fabric-iq-gwm"),
            "foundry_iq_knowledge": (["knowledge_base_retrieve"], "gwm-knowledge-mcp"),
            "web_iq_public_context": (["knowledge_base_retrieve"], "public-context-mcp"),
            "work_iq_mail": (["fetch"], "work-iq")})
        self.assertEqual(tools["no_fabric"], {key: value for key, value in tools["with_iq"].items()
                                              if key != "fabric_iq_client_map"})
        self.assertEqual(tools["without_iq"], {})

    def test_the_digest_follows_the_content_not_the_metadata(self):
        body = foundry.render(REPO / foundry.VARIANTS["with_iq"], VALUES, "with_iq")
        again = foundry.render(REPO / foundry.VARIANTS["with_iq"], VALUES, "with_iq")
        self.assertEqual(body, again)
        self.assertEqual(foundry.digest({**body, "metadata": {"other": "x"}}), body["metadata"][foundry.DIGEST_KEY])
        changed = foundry.render(REPO / foundry.VARIANTS["with_iq"], {**VALUES, "agent_reasoning_effort": "medium"},
                                 "with_iq")
        self.assertNotEqual(changed["metadata"][foundry.DIGEST_KEY], body["metadata"][foundry.DIGEST_KEY])

    def test_a_model_without_reasoning_takes_no_reasoning_setting(self):
        body = foundry.render(REPO / foundry.VARIANTS["without_iq"], {**VALUES, "agent_reasoning_effort": None},
                              "without_iq")
        self.assertNotIn("reasoning", body["definition"])

    def test_every_placeholder_needs_a_known_value(self):
        with self.assertRaisesRegex(foundry.DefinitionError, r"No value for \{\{fabric_iq_connection\}\}"):
            foundry.render(REPO / foundry.VARIANTS["with_iq"], {**VALUES, "fabric_iq_connection": ""}, "with_iq")
        root = self.copy()
        path = root / "agents" / "gwm-without-iq" / "agent.json"
        path.write_text(path.read_text(encoding="utf-8").replace("{{agent_display_name}}", "{{tenant_secret}}"),
                        encoding="utf-8")
        with self.assertRaisesRegex(foundry.DefinitionError, r"Unknown placeholder \{\{tenant_secret\}\}"):
            foundry.render(path.parent, VALUES, "without_iq")

    def test_tools_are_exact_read_only_mcp_tools_without_approval_steps(self):
        cases = {
            "require_approval must be never": {"require_approval": "always"},
            "allowed_tools must name at least one tool": {"allowed_tools": []},
            "server_description must be 1 to 1,024 characters": {"server_description": "x" * 1025},
            "keys must be exactly": {"authorization": "x"},
            "keys must be exactly allowed_tools": {"headers": {"Authorization": "Bearer " + "x"}},
            "type must be mcp": {"type": "openapi"},
            "server_label must be": {"server_label": "Fabric IQ"},
        }
        for message, change in cases.items():
            with self.subTest(message):
                root = self.copy()
                path = root / "agents" / "gwm-with-iq" / "tools" / "WorkIQMail.json"
                path.write_text(json.dumps({**json.loads(path.read_text(encoding="utf-8")), **change}), encoding="utf-8")
                with self.assertRaisesRegex(foundry.DefinitionError, message):
                    foundry.load(path.parent.parent)

    def test_unknown_placeholders_fail_rendering(self):
        root = self.copy()
        path = root / "agents" / "gwm-with-iq" / "tools" / "WorkIQMail.json"
        tool = json.loads(path.read_text(encoding="utf-8"))
        tool["server_url"] = "{{work_iq_assertion}}"
        path.write_text(json.dumps(tool), encoding="utf-8")
        with self.assertRaisesRegex(foundry.DefinitionError, r"Unknown placeholder \{\{work_iq_assertion\}\}"):
            foundry.render(path.parent.parent, VALUES, "with_iq")

    def test_definitions_keep_their_parts_in_their_own_files(self):
        root = self.copy()
        source = root / "agents" / "gwm-with-iq"
        shutil.copy(source / "tools" / "WorkIQMail.json", source / "tools" / "WorkIQMailCopy.json")
        with self.assertRaisesRegex(foundry.DefinitionError, "its own server_label"):
            foundry.load(source)
        agent = json.loads((source / "agent.json").read_text(encoding="utf-8"))
        agent["definition"]["instructions"] = "inline"
        (source / "agent.json").write_text(json.dumps(agent), encoding="utf-8")
        with self.assertRaisesRegex(foundry.DefinitionError, "must not inline instructions or tools"):
            foundry.load(source)

    def test_the_shared_files_must_stay_byte_identical(self):
        root = self.copy()
        self.assertEqual(foundry.validate(root)["without_iq"], [])
        path = root / "agents" / "gwm-no-fabric" / "instructions.md"
        path.write_text(path.read_text(encoding="utf-8") + "\nOne more rule.\n", encoding="utf-8")
        with self.assertRaisesRegex(foundry.DefinitionError, "instructions.md must be byte-identical"):
            foundry.validate(root)

    def test_status_compares_the_latest_version_with_the_rendered_digest(self):
        body = foundry.render(REPO / foundry.VARIANTS["with_iq"], VALUES, "with_iq")
        latest = {"versions": {"latest": {"version": "3", "metadata": dict(body["metadata"])}}}
        self.assertEqual(foundry.status(None, body), "missing")
        self.assertEqual(foundry.status(latest, body), "current")
        latest["versions"]["latest"]["metadata"][foundry.DIGEST_KEY] = "0" * 64
        self.assertEqual(foundry.status(latest, body), "changed")
        self.assertEqual(foundry.status({"versions": {"latest": {"version": "1"}}}, body), "changed")

    def test_agent_urls_address_only_valid_agent_names(self):
        endpoint = "https://ai-demo.services.ai.azure.com/api/projects/demo/"
        self.assertEqual(foundry.agent_url(endpoint), "https://ai-demo.services.ai.azure.com/api/projects/demo/agents"
                                                      "?api-version=v1")
        self.assertEqual(foundry.agent_url(endpoint, "demo-gwm-with-iq", versions=True),
                         "https://ai-demo.services.ai.azure.com/api/projects/demo/agents/demo-gwm-with-iq/versions"
                         "?api-version=v1")
        for name in ("../other", "a" * 64, "-leading", "with space"):
            with self.subTest(name=name), self.assertRaises(foundry.DefinitionError):
                foundry.agent_url(endpoint, name)

    def test_the_cli_renders_and_validates_offline(self):
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as handle:
            json.dump(VALUES, handle)
        self.addCleanup(Path(handle.name).unlink)
        stdout = io.StringIO()
        with contextlib.redirect_stdout(stdout):
            self.assertEqual(foundry.main(["render", "--source", str(REPO / "agents" / "gwm-no-fabric"),
                                           "--values", handle.name, "--variant", "no_fabric"]), 0)
        self.assertEqual(json.loads(stdout.getvalue())["metadata"]["variant"], "no_fabric")
        stdout = io.StringIO()
        with contextlib.redirect_stdout(stdout):
            self.assertEqual(foundry.main(["validate"]), 0)
        self.assertEqual(set(json.loads(stdout.getvalue())), set(foundry.VARIANTS))


if __name__ == "__main__":
    unittest.main()
