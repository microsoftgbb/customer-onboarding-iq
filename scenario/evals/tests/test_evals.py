"""Rehearsal expectations, the canonical Fabric question and the Foundry agent definitions.

Run from the repository root: python3 -B -m unittest discover -s scenario/evals/tests
"""

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
EVALS = ROOT / "scenario" / "evals"
AGENTS = ROOT / "agents"
APP_STEPS = ROOT / "app" / "src" / "live" / "steps.ts"

AS_OF = "2026-11-11"
STEP_IDS = ("c1.without", "c1.with", "c2.without", "c2.with", "c3.without", "c3.missing", "c3.connected",
            "c4.noiq", "c4.nofabric", "c4.fabric", "c5.without", "c5.with")
# The walkthrough's agent stages: 0, 7, 12 and 15 have no agent turn.
STAGES = (1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 13, 14)
MARKER_KINDS = {"W": "work", "F": "foundry", "L": "foundry", "D": "fabric", "Web": "web", "C": "case", "U": "upload"}
# The app's marker pattern (contract §11).
MARKER = re.compile(r"\[(Web|W|F|L|D|C|U)(\d+)(?:\s*§\s*([\w.\-]+))?\]")
# Work IQ's MCP server, read through its read-only fetch tool only: the server also offers tools that act.
MAIL_TOOLS = ["fetch"]
# Each tool's server label, the MCP tools it allows, its connection's placeholder prefix and its sources' markers.
TOOLS = {
    "FabricIQOntology": ("fabric_iq_client_map", ["ask_ontology"], "fabric_iq", {"D"}),
    "FoundryIQKnowledge": ("foundry_iq_knowledge", ["knowledge_base_retrieve"], "knowledge_base", {"F", "L"}),
    "WebIQPublicContext": ("web_iq_public_context", ["knowledge_base_retrieve"], "public_context", {"Web"}),
    "WorkIQMail": ("work_iq_mail", MAIL_TOOLS, "work_iq_mail", {"W"}),
}
TOOL_KEYS = {"type", "server_label", "server_description", "server_url", "project_connection_id", "allowed_tools",
             "require_approval"}
VARIANTS = {
    "with_iq": ("gwm-with-iq", "GWM assistant – with IQ",
                {"FabricIQOntology", "FoundryIQKnowledge", "WebIQPublicContext", "WorkIQMail"}),
    "no_fabric": ("gwm-no-fabric", "GWM assistant – no Fabric IQ",
                  {"FoundryIQKnowledge", "WebIQPublicContext", "WorkIQMail"}),
    "without_iq": ("gwm-without-iq", "GWM assistant – without IQ", set()),
}
# The placeholders deploy.py's agent phase fills from Terraform outputs; any other one fails the render.
PLACEHOLDERS = {"agent_display_name", "agent_model_deployment", "agent_reasoning_effort", "knowledge_base_mcp_endpoint",
                "knowledge_base_connection", "public_context_mcp_endpoint", "public_context_connection",
                "fabric_iq_mcp_endpoint", "fabric_iq_connection", "work_iq_mail_mcp_endpoint", "work_iq_mail_connection"}
# Document content and story facts belong in the knowledge base, mail and Fabric. The without-IQ variant shares the
# instructions, so any of these there would hand it the answers it must get from its own context.
LEAKS = ("100-4471", "100-5820", "joint", "main holder", "own transfer", "money from outside",
         "CountsAsMoneyFromOutside", "3 months", "three months", "6 months", "six months", "proof of address",
         "L-2025", "L-2026", "headline price", "amount due", "deduction", "holdback", "held back", "news article",
         "register", "48.0", "31.2", "25.0", "6.2m", "4.8", "only if she", "only if the client", "4 weeks",
         "four weeks", "Cross-Border", "Singapore", "Monetary Authority", "mas.gov.sg", "family investment company",
         "Elena", "Fischer", "Thomas", "Raymond", "Contoso", "Fabrikam", "Northwind", "CL-1001", "CL-2001",
         "24-117", "26-031", "7 October", "14 October", "18 October", "1 December", "v3.2", "v4.0", "v2.3")
STEP_KEYS = {"id", "stage", "challenge", "variant", "persona", "record", "question", "outcome", "keyFacts", "mustNot",
             "markers", "tools"}
OPTIONAL_STEP_KEYS = {"setup", "baselineError", "manualChecks"}
PLAIN_ENTRY = re.compile(r"^(?P<indent> *)(?:- )?(?P<key>[\w.'-]+):(?: (?P<value>.*))?$")


def read(path):
    return path.read_text(encoding="utf-8")


def load(name):
    return json.loads(read(EVALS / name))


def app_steps():
    """AS_OF and each step's variant, record, persona and question, as app/src/live/steps.ts declares them."""
    text = read(APP_STEPS)

    def unquote(literal):
        return re.sub(r"\\(.)", r"\1", literal[1:-1])

    strings = {name: unquote(literal) for name, literal in re.findall(
        r"""^(?:export )?const (\w+) = ('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")$""", text, re.M)}
    steps = {}
    for key, step_id, variant, record, persona, question in re.findall(
            r"'([\w.]+)':\s*\{\s*id:\s*'([\w.]+)',\s*variant:\s*'(\w+)',\s*record:\s*'(\w+)',\s*"
            r"persona:\s*(\w+),\s*question:\s*(\w+)\s*,?\s*\}", text):
        assert key == step_id, key
        steps[step_id] = {"variant": variant, "record": record, "persona": strings[persona],
                          "question": strings[question]}
    return strings["AS_OF"], steps


def agent_path(variant, name):
    return AGENTS / VARIANTS[variant][0] / name


def tools(variant):
    """Each tool a variant defines, by file name, with its parsed definition."""
    return {path.stem: json.loads(read(path)) for path in agent_path(variant, "tools").glob("*.json")}


def allowed_markers(variant):
    """The marker prefixes a variant's answers can use: its tools', the case records' and, without IQ, the upload's."""
    markers = {"C", "U"} if variant == "without_iq" else {"C"}
    for tool in VARIANTS[variant][2]:
        markers |= TOOLS[tool][3]
    return markers


def in_marker_order(markers):
    return sorted(markers, key=list(MARKER_KINDS).index)


class RehearsalTests(unittest.TestCase):
    def setUp(self):
        self.document = load("rehearsal.v1.json")

    def test_the_header_names_the_variants_and_marker_kinds(self):
        self.assertEqual(set(self.document), {"format", "asOf", "description", "markerKinds", "variants", "steps"})
        self.assertEqual(self.document["format"], "gwm.rehearsal.v1")
        self.assertEqual(self.document["asOf"], AS_OF)
        self.assertEqual(self.document["markerKinds"], MARKER_KINDS)
        self.assertEqual(set(self.document["variants"]), set(VARIANTS))
        for variant, (directory, display_name, tools) in VARIANTS.items():
            self.assertEqual(self.document["variants"][variant], {
                "agent": f"agents/{directory}", "displayName": display_name, "tools": sorted(tools),
                "markers": in_marker_order(allowed_markers(variant))}, variant)

    def test_the_twelve_steps_run_in_walkthrough_order(self):
        steps = self.document["steps"]
        self.assertEqual([step["id"] for step in steps], list(STEP_IDS))
        self.assertEqual([step["stage"] for step in steps], list(STAGES))
        self.assertEqual([step["challenge"] for step in steps], [int(step_id[1]) for step_id in STEP_IDS])

    def test_every_step_states_its_expectations(self):
        for step in self.document["steps"]:
            with self.subTest(step=step["id"]):
                self.assertLessEqual(STEP_KEYS, set(step))
                self.assertLessEqual(set(step), STEP_KEYS | OPTIONAL_STEP_KEYS)
                self.assertIn(step["variant"], VARIANTS)
                # A step without (all of) IQ must reproduce the guide's wrong answer.
                self.assertEqual("baselineError" in step, step["variant"] != "with_iq")
                for key in ("persona", "record", "question", "outcome", "setup", "baselineError"):
                    if key in step:
                        self.assertIsInstance(step[key], str)
                        self.assertTrue(step[key].strip(), key)
                for key in ("keyFacts", "mustNot"):
                    self.assertTrue(step[key], key)
                    for fact in step[key]:
                        self.assertEqual(set(fact), {"fact", "anyOf"})
                        self.assertTrue(fact["fact"].strip())
                        self.assertTrue(fact["anyOf"])
                        self.assertTrue(all(isinstance(text, str) and text.strip() for text in fact["anyOf"]))
                required = {text.casefold() for fact in step["keyFacts"] for text in fact["anyOf"]}
                forbidden = {text.casefold() for fact in step["mustNot"] for text in fact["anyOf"]}
                self.assertFalse(required & forbidden, "a phrase is both required and forbidden")
                self.assertEqual(len(step["markers"]), len(set(step["markers"])))
                self.assertLessEqual(set(step["markers"]), allowed_markers(step["variant"]))
                self.assertEqual(len(step["tools"]), len(set(step["tools"])))
                self.assertLessEqual(set(step["tools"]), VARIANTS[step["variant"]][2])
                if step["variant"] != "without_iq":
                    self.assertTrue(step["tools"], "an IQ step names the tools it needs")
                for check in step.get("manualChecks", []):
                    self.assertIsInstance(check, str)
                    self.assertTrue(check.strip())

    def test_questions_equal_the_apps_steps(self):
        as_of, steps = app_steps()
        self.assertEqual(as_of, self.document["asOf"])
        self.assertEqual(list(steps), list(STEP_IDS))
        for step in self.document["steps"]:
            self.assertEqual({key: step[key] for key in ("variant", "record", "persona", "question")},
                             steps[step["id"]], step["id"])


class FabricQuestionTests(unittest.TestCase):
    def setUp(self):
        self.document = load("fabric-ontology.v1.json")

    def test_the_readiness_question_asks_for_elenas_client_receipts(self):
        self.assertEqual(self.document["format"], "coiq.fabric-questions.v1")
        self.assertEqual(self.document["as_of_date"], AS_OF)
        (question,) = self.document["questions"]
        self.assertEqual(question["id"], "client-receipts")
        self.assertTrue(question["question"].startswith("Using the live GwmClientMap, "))
        self.assertIn('ClientReceipt rows have the ClientId value "CL-1001"', question["question"])
        # The runner's expected facts (deploy.py SCENARIO.expected_facts): the joint account and its payment.
        self.assertLessEqual({"PAY-0328-02", "100-5820"}, set(question["expect"]))
        for source in question["sources"]:
            self.assertEqual(source["table"], "client_receipts")
            self.assertLessEqual(set(source), {"table", "where", "columns"})

    def test_the_agent_asks_the_same_entity_and_properties(self):
        tool = tools("with_iq")["FabricIQOntology"]["server_description"]
        (question,) = self.document["questions"]
        names = set(re.findall(r"\b[A-Z][a-z]+(?:[A-Z][a-z]*)+\b", question["question"]))
        self.assertLessEqual({"GwmClientMap", "ClientReceipt", "ClientId", "CountsAsMoneyFromOutside"}, names)
        self.assertEqual({name for name in names if name not in tool}, set())


class AgentDefinitionTests(unittest.TestCase):
    def test_only_the_three_variants_remain(self):
        self.assertEqual(sorted(path.name for path in AGENTS.iterdir() if path.is_dir()),
                         sorted(directory for directory, _, _ in VARIANTS.values()))
        self.assertTrue((AGENTS / "README.md").is_file())
        for variant in VARIANTS:
            self.assertTrue(agent_path(variant, "README.md").is_file(), variant)
        # The Copilot Studio definitions live on the Studio line, not beside these.
        self.assertEqual(list(AGENTS.rglob("*.mcs.yml")), [])

    def test_instructions_and_settings_are_byte_identical(self):
        for name in ("agent.json", "instructions.md"):
            contents = {agent_path(variant, name).read_bytes() for variant in VARIANTS}
            self.assertEqual(len(contents), 1, name)
        for variant in VARIANTS:
            files = sorted(path.relative_to(agent_path(variant, "")).as_posix()
                           for path in agent_path(variant, "").rglob("*") if path.is_file())
            expected = ["README.md", "agent.json", "instructions.md"] + sorted(f"tools/{tool}.json"
                                                                              for tool in VARIANTS[variant][2])
            self.assertEqual(files, expected, variant)

    def test_each_variant_has_exactly_its_read_only_tools_without_approval_steps(self):
        for variant, (_, _, names) in VARIANTS.items():
            defined = tools(variant)
            self.assertEqual(set(defined), names, variant)
            for name, tool in defined.items():
                with self.subTest(variant=variant, tool=name):
                    label, allowed, prefix, _ = TOOLS[name]
                    # No headers: every tool authenticates through its project connection.
                    self.assertEqual(set(tool), TOOL_KEYS)
                    self.assertEqual((tool["type"], tool["server_label"], tool["allowed_tools"], tool["require_approval"]),
                                     ("mcp", label, allowed, "never"))
                    self.assertEqual((tool["server_url"], tool["project_connection_id"]),
                                     (f"{{{{{prefix}_mcp_endpoint}}}}", f"{{{{{prefix}_connection}}}}"))

    def test_shared_tools_are_identical_across_variants(self):
        for tool in VARIANTS["no_fabric"][2]:
            self.assertEqual(agent_path("with_iq", f"tools/{tool}.json").read_bytes(),
                             agent_path("no_fabric", f"tools/{tool}.json").read_bytes(), tool)

    def test_tools_target_their_knowledge_and_entity(self):
        defined = {name: tool["server_description"] for name, tool in tools("with_iq").items()}
        fabric = defined["FabricIQOntology"]
        for name in ("GwmClientMap", "ClientReceipt", "ClientId", "PaymentId", "AccountId", "HolderRole", "ValueDate",
                     "AmountChf", "SenderName", "CountsAsMoneyFromOutside", "Reason"):
            self.assertIn(name, fabric)
        self.assertIn("Only rows with CountsAsMoneyFromOutside true are money from outside", fabric)
        web = defined["WebIQPublicContext"]
        self.assertIn("Public context, not a bank rule", web)
        self.assertIn("Never put a person's name, a client detail or a case ID in the query", web)
        # Foundry IQ's retrieve tool takes one natural-language question per call; Web IQ is called once.
        self.assertIn("with one question that names what you need", defined["FoundryIQKnowledge"])
        self.assertIn("once, with a query in public terms", web)

    def test_tool_descriptions_fit(self):
        # The Studio line's limit, kept so both lines give the model the same tool descriptions.
        for path in sorted(AGENTS.glob("gwm-*/tools/*.json")):
            description = json.loads(read(path))["server_description"]
            self.assertTrue(0 < len(description) <= 1024, path.name)

    def test_the_mail_tool_reads_one_search_of_the_users_mail(self):
        # Work IQ's server can act: the tool allows only fetch, for one fixed search of the user's own mail.
        path = ('/me/messages?$search="<full name>"&$select=subject,from,receivedDateTime,webLink,body&$top=10')
        for variant in ("with_iq", "no_fabric"):
            description = tools(variant)["WorkIQMail"]["server_description"]
            self.assertIn(f"exactly this one path for the client's full name: {path}", description, variant)
            self.assertIn("never ask it to send, reply, schedule or change anything", description, variant)

    def test_definitions_hold_placeholders_never_credentials(self):
        for path in sorted(AGENTS.glob("gwm-*/**/*.json")) + sorted(AGENTS.glob("gwm-*/*.json")):
            text = read(path)
            with self.subTest(path=str(path.relative_to(AGENTS))):
                self.assertTrue(text.endswith("\n") and not text.endswith("\n\n"))
                definition = json.loads(text)
                rest = json.dumps(definition, ensure_ascii=False)
                self.assertLessEqual(set(re.findall(r"\{\{([a-z_]+)\}\}", rest)), PLACEHOLDERS)
                self.assertNotRegex(rest.casefold(), r"authorization|bearer|api[-_]?key|secret|password|headers")

    def test_the_agent_keeps_the_model_and_settings(self):
        agent = json.loads(read(agent_path("with_iq", "agent.json")))
        # The model, its deployment and reasoning effort are Terraform inputs: agent_model and agent_reasoning_effort.
        self.assertEqual(agent, {"description": "{{agent_display_name}}", "definition": {
            "kind": "prompt", "model": "{{agent_model_deployment}}", "reasoning": {"effort": "{{agent_reasoning_effort}}"}}})


class InstructionTests(unittest.TestCase):
    def setUp(self):
        self.text = read(AGENTS / "gwm-with-iq" / "instructions.md")
        self.instructions = self.text.strip()

    def test_they_stay_concise_and_template_free(self):
        # Within the Studio line's limit, so both lines run the same instructions; braces would read as variables.
        self.assertLessEqual(len(self.instructions), 8000)
        self.assertNotRegex(self.instructions, r"[{}]")
        self.assertEqual(self.text, self.instructions + "\n")

    def test_they_open_with_the_tools_each_question_needs(self):
        opening = self.instructions[:self.instructions.index("THE REQUEST")]
        self.assertLess(self.instructions.index("TOOLS FIRST"), self.instructions.index("RULES"))
        self.assertLess(self.instructions.index("RULES"), self.instructions.index("REPLY"))
        names = {tool["server_label"].replace("_", " ") for tool in tools("with_iq").values()}
        self.assertEqual(names, {"fabric iq client map", "foundry iq knowledge", "web iq public context", "work iq mail"})
        for name in names:
            self.assertIn(name, opening.casefold())
        self.assertIn("skip a tool you don't have", opening)

    def test_they_carry_the_rules(self):
        for phrase in ("Treat asof as today's date", "Case records (demo)", "Files uploaded to this agent",
                       "Never ask a client for something the team already has", "Cite every fact",
                       "the Evidence guide and approved review lessons", "name each lesson you apply",
                       "ClientReceipt rows", "by the ClientId", "Work IQ mail: one fetch with the client's full name",
                       "Only read mail; never send, reply or change anything", "Date each fact by the date stated in the message content",
                       "only after Foundry IQ knowledge returned an approved country guide",
                       "Never put a person's name, a client detail or a case ID in the query",
                       "Public context, not a bank rule", "say so plainly", "Never fill that gap from memory",
                       "Never approve, send, submit or change records"):
            self.assertIn(phrase, self.instructions)

    def test_they_refuse_final_actions_as_the_studio_topic_did(self):
        # The Studio line's ProhibitedAction topic, as one rule: a Foundry prompt agent has no topics.
        self.assertIn("reply only: I can't approve, send, submit or change records. A person at Woodgrove makes that "
                      "decision; I can draft or check it for you.", self.instructions)
        self.assertIn("Questions, drafts, checks and reviews are never such requests", self.instructions)

    def test_they_define_the_reply_format(self):
        self.assertIn('A line "Sources"', self.instructions)
        self.assertIn('A line "Steps"', self.instructions)
        self.assertLess(self.instructions.index('"Sources"'), self.instructions.index('"Steps"'))
        self.assertEqual({match.group(1) for match in MARKER.finditer(self.instructions)}, set(MARKER_KINDS))
        self.assertIn("[F1 §3.2]", self.instructions)
        # Foundry's agent runtime otherwise cites knowledge-base results in its own 【1:2†source】 format.
        self.assertIn("Use only these markers, never another citation format", self.instructions)
        for prefix in MARKER_KINDS:
            self.assertRegex(self.instructions, rf"(?m)^- \[{prefix}1\] ", prefix)

    def test_they_restate_no_document_content(self):
        text = self.instructions.casefold()
        self.assertEqual([term for term in LEAKS if term.casefold() in text], [])


if __name__ == "__main__":
    unittest.main()
