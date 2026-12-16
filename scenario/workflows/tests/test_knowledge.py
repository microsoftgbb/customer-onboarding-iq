import re
import shutil
import tempfile
import unittest
from decimal import Decimal
from pathlib import Path

from _support import corpus, fixtures

import build_fabric_payloads as build
from gwm import corpus_problems, documents, front_matter
from gwm.receipts import amount_due

NOTICE = "Fictional Woodgrove document for a demonstration; not legal advice or any real bank's policy."
# The joint account and the payment into it live only in Fabric data; Singapore's rules only in the country guides.
JOINT_ACCOUNT = re.compile(r"100-5820|\bjoint\b|6[.,]2 ?m\b|6[ ,']?200[ ,']?000|CHF 6\.2", re.IGNORECASE)
EXPECTED = {
    "bank-instructions/current": [("AOG", "2.7"), ("CCG", "5.1"), ("CDG", "4.0")],
    "bank-instructions/archive": [("CDG", "3.2")],
    "shared-definitions": [("EVG", "2.0"), ("GLOSSARY", "1.4")],
    "review-lessons/published": [("L-2025-006", "1"), ("L-2025-011", "1"), ("L-2025-014", "1")],
    "review-lessons/drafts": [(f"L-2026-D0{number}", "0.1") for number in range(1, 5)],
    "case-files/24-117": [("REG-FABRIKAM", "1"), ("SPA-24-117", "1")],
    "country-guides/published": [("CG-HK", "3.0"), ("CG-SG", "2.3"), ("CG-UK", "4.1")],
    "country-guides/drafts": [("CG-SG", "2.4")],
    "country-guides/archive": [("CG-SG", "2.2")],
}


def document(folder, doc_id="CDG", version="4.0", status="published", body="## §1 Scope\n", **changes):
    meta = {"doc_id": doc_id, "version": f'"{version}"', "title": "Client documents guide", "library": "Bank instructions",
            "folder": folder, "status": status, "effective_from": "2026-11-01", "effective_to": "null",
            "owner": "Client Documentation team", "citation": f"Client documents guide v{version}"}
    meta.update(changes)
    lines = [f"{key}: {value}" for key, value in meta.items() if value is not None]
    return "---\n" + "\n".join(lines) + f"\n---\n> {NOTICE}\n\n{body}"


def path_of(folder, doc_id="CDG", version="4.0"):
    return f"gwm/{folder}/{doc_id}_v{version}.md"


class FrontMatterTests(unittest.TestCase):
    def test_simple_key_values_quotes_nulls_and_comments(self):
        text = ("---\n# a comment\ndoc_id: CDG\nversion: \"4.0\"   # quoted\nstatus: published            # one of three\n"
                "title: Guide: proof of address\nempty:\nnothing: ~\neffective_to: null\nlabel: 'v1 # not a comment'\n\n"
                "---\nbody")
        self.assertEqual(front_matter(text), {
            "doc_id": "CDG", "version": "4.0", "status": "published", "title": "Guide: proof of address",
            "empty": None, "nothing": None, "effective_to": None, "label": "v1 # not a comment"})
        self.assertEqual(front_matter("---\r\nversion: 2.10\r\n---\r\n"), {"version": "2.10"})

    def test_anything_beyond_simple_front_matter_is_refused(self):
        for broken, message in (("no front matter", "starts with front matter"),
                                ("---\ntitle: x\n", "no closing ---"),
                                ("---\ntitle: x\ntitle: y\n---\n", "duplicate key title"),
                                ("---\nnot a pair\n---\n", "simple 'key: value'"),
                                ("---\nowner:\n  name: x\n---\n", "simple 'key: value'"),
                                ("---\ntitle:x\n---\n", "simple 'key: value'"),
                                ("---\ntitle: \"open\n---\n", "unterminated"),
                                ("---\ntitle: \"a\" b\n---\n", "text after a quoted value")):
            with self.assertRaisesRegex(ValueError, message, msg=broken):
                front_matter(broken)


class CorpusRuleTests(unittest.TestCase):
    def setUp(self):
        self.corpus = {
            path_of("bank-instructions/current"): document("bank-instructions/current"),
            path_of("bank-instructions/archive", version="3.2"):
                document("bank-instructions/archive", version="3.2", status="archived", effective_from="2026-02-01",
                         effective_to="2026-10-31"),
            path_of("review-lessons/drafts", "L-2026-D01", "0.1"):
                document("review-lessons/drafts", "L-2026-D01", "0.1", status="draft", effective_from="null"),
        }

    def test_every_document_is_returned_with_its_lakehouse_path(self):
        found = documents(self.corpus)
        self.assertEqual([item["path"] for item in found], sorted(self.corpus))
        archived = found[0]
        self.assertEqual({key: archived[key] for key in ("path", "files_path", "doc_id", "version", "status", "folder")}, {
            "path": "gwm/bank-instructions/archive/CDG_v3.2.md",
            "files_path": "Files/gwm/bank-instructions/archive/CDG_v3.2.md",
            "doc_id": "CDG", "version": "3.2", "status": "archived", "folder": "bank-instructions/archive"})
        self.assertEqual(archived["text"], self.corpus[archived["path"]])
        self.assertEqual((archived["effective_to"], found[2]["effective_from"]), ("2026-10-31", None))

    def test_the_folder_in_the_front_matter_is_the_files_folder(self):
        corpus = dict(self.corpus, **{path_of("shared-definitions", "EVG", "2.0"):
                                      document("shared-definitions/evidence", "EVG", "2.0")})
        self.assertEqual(corpus_problems(corpus), [
            "gwm/shared-definitions/EVG_v2.0.md: front matter folder is 'shared-definitions/evidence', but the file is in "
            "'shared-definitions'"])

    def test_archive_drafts_and_other_folders_hold_one_status_each(self):
        corpus = {
            path_of("country-guides/archive", "CG-SG", "2.2"): document("country-guides/archive", "CG-SG", "2.2"),
            path_of("country-guides/drafts", "CG-SG", "2.4"): document("country-guides/drafts", "CG-SG", "2.4", status="archived"),
            path_of("country-guides/published", "CG-SG", "2.3"): document("country-guides/published", "CG-SG", "2.3", status="draft"),
            path_of("case-files/24-117", "SPA-24-117", "1"): document("case-files/24-117", "SPA-24-117", "1", status="final"),
        }
        self.assertEqual(corpus_problems(corpus), [
            "gwm/case-files/24-117/SPA-24-117_v1.md: status 'final' is not one of ['published', 'archived', 'draft']",
            "gwm/country-guides/archive/CG-SG_v2.2.md: a document in country-guides/archive must be archived, not published",
            "gwm/country-guides/drafts/CG-SG_v2.4.md: a document in country-guides/drafts must be draft, not archived",
            "gwm/country-guides/published/CG-SG_v2.3.md: a document in country-guides/published must be published, not draft"])

    def test_doc_id_and_version_are_unique_and_name_the_file(self):
        corpus = dict(self.corpus, **{
            path_of("bank-instructions/old", version="4.0"): document("bank-instructions/old"),
            "gwm/bank-instructions/current/client-documents.md": document("bank-instructions/current", "CCG", "5.1"),
        })
        self.assertEqual(corpus_problems(corpus), [
            "gwm/bank-instructions/current/client-documents.md: the file name must be CCG_v5.1.md",
            "gwm/bank-instructions/old/CDG_v4.0.md: CDG version 4.0 is also gwm/bank-instructions/current/CDG_v4.0.md"])

    def test_required_keys_values_and_dates(self):
        corpus = {
            path_of("a", "A"): document("a", "A", owner=None, citation=None),
            path_of("b", "B"): document("b", "B", title="null"),
            path_of("c", "C"): document("c", "C", effective_from="1 Nov 2026"),
            path_of("d", "D"): document("d", "D", effective_from="2026-12-01", effective_to="2026-11-30"),
            path_of("e", "cdg", "v4"): document("e", "cdg", "v4"),
        }
        self.assertEqual(corpus_problems(corpus), [
            "gwm/a/A_v4.0.md: front matter lacks owner, citation",
            "gwm/b/B_v4.0.md: front matter has no value for title",
            "gwm/c/C_v4.0.md: effective_from '1 Nov 2026' is not an ISO date or null",
            "gwm/d/D_v4.0.md: effective_from is after effective_to",
            "gwm/e/cdg_vv4.md: doc_id 'cdg' is not upper case letters, digits and hyphens",
            "gwm/e/cdg_vv4.md: version 'v4' is not numbers separated by dots"])

    def test_documents_live_under_gwm_folders(self):
        corpus = {"policy/CDG_v4.0.md": document("policy"), "gwm/CDG_v4.0.md": document(""),
                  "gwm/Bank Instructions/CDG_v4.0.md": document("Bank Instructions"),
                  "gwm/x/CDG_v4.0.txt": document("x"), "gwm/x/CDG_v4.0.md": "no front matter"}
        problems = corpus_problems(corpus)
        self.assertEqual(len(problems), 5)
        self.assertEqual(sum(problem.endswith("a document lives at gwm/<folder>/<doc_id>_v<version>.md")
                             for problem in problems), 4)
        self.assertIn("gwm/x/CDG_v4.0.md: a document starts with front matter between --- lines", problems)
        with self.assertRaisesRegex(ValueError, "The knowledge corpus breaks its rules: "):
            documents(corpus)

    def test_the_builder_loads_only_the_gwm_corpus_without_readmes(self):
        directory = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, directory)
        for relative, text in {**self.corpus, "gwm/README.md": "# About", "gwm/case-files/README.md": "# About",
                               "README.md": "# Corpus", "policy/OLD_v1.md": "old corpus"}.items():
            (directory / relative).parent.mkdir(parents=True, exist_ok=True)
            (directory / relative).write_text(text, encoding="utf-8")
        loaded = build.load_knowledge(directory)
        self.assertEqual(loaded, self.corpus)
        self.assertEqual(len(documents(loaded)), 3)


class RealCorpusTests(unittest.TestCase):
    """The authored corpus in scenario/knowledge/gwm against the data contract (§5) and the leak rules."""

    @classmethod
    def setUpClass(cls):
        cls.corpus = corpus()
        cls.documents = documents(cls.corpus)
        cls.by_id = {(item["doc_id"], item["version"]): item for item in cls.documents}

    def text(self, doc_id, version):
        return self.by_id[(doc_id, version)]["text"]

    def test_every_folder_holds_the_expected_documents(self):
        found = {}
        for item in self.documents:
            found.setdefault(item["folder"], []).append((item["doc_id"], item["version"]))
        self.assertEqual(found, EXPECTED)

    def test_every_document_is_fictional_titled_and_cites_by_section(self):
        for item in self.documents:
            self.assertIn(NOTICE, item["text"], item["path"])
            self.assertRegex(item["text"], r"(?m)^# \S", item["path"])
            self.assertRegex(item["text"], r"(?m)^## §\d+(\.\d+)* \S", item["path"])

    def test_the_client_documents_guide_changed_three_months_from_six(self):
        self.assertIn("Proof of address must be no more than 3 months old on the day it is checked.", self.text("CDG", "4.0"))
        self.assertIn("no more than 6 months old", self.text("CDG", "3.2"))
        self.assertEqual(self.by_id[("CDG", "4.0")]["effective_from"], "2026-11-01")
        self.assertEqual((self.by_id[("CDG", "3.2")]["effective_from"], self.by_id[("CDG", "3.2")]["effective_to"]),
                         ("2026-02-01", "2026-10-31"))

    def test_the_evidence_guide_compares_with_the_amount_due(self):
        self.assertIn("Compare the money received with the amount due to the client under the signed agreement, not the "
                      "headline price. List each deduction with its section.", self.text("EVG", "2.0"))
        glossary = self.text("GLOSSARY", "1.4")
        self.assertNotRegex(glossary, r"(?i)client's accounts")

    def test_the_signed_agreement_states_the_sale_terms(self):
        (terms,) = fixtures()["catalogs"]["sale_terms"]
        agreement = self.text(terms["agreement_doc_id"], "1")

        def millions(value):
            return f"CHF {Decimal(value) / 1_000_000:.1f}m"

        for text in (terms["buyer"], terms["seller"], millions(terms["price_chf"]), millions(amount_due(terms)),
                     "nominated accounts"):
            self.assertIn(text, agreement)
        for item in terms["deductions"]:
            self.assertRegex(agreement, rf"(?m)^## {re.escape(item['section'])} ")
            self.assertIn(millions(item["amount_chf"]), agreement)
        self.assertIn("March 2027", agreement)
        register = self.text("REG-FABRIKAM", "1")
        self.assertIn("Contoso Industrial Group", register)
        self.assertIn("Elena Fischer", register)

    def test_the_lessons_and_the_singapore_guide_say_what_the_steps_need(self):
        lesson = self.text("L-2025-014", "1")
        for text in ("23-882", "signed sale agreement", "register"):
            self.assertIn(text, lesson)
        self.assertEqual(self.by_id[("L-2025-014", "1")]["effective_from"], "2026-10-20")
        guide = self.by_id[("CG-SG", "2.3")]
        self.assertEqual((guide["effective_from"], guide["owner"]), ("2026-09-01", "Cross-Border team"))
        for section in ("§2", "§4", "§5", "§6"):
            self.assertRegex(guide["text"], rf"(?m)^## {section} ")
        self.assertIn("at least 4 weeks before travel", guide["text"])
        self.assertIn("family investment company", guide["text"])

    def test_the_corpus_obeys_the_leak_rules(self):
        for item in self.documents:
            self.assertIsNone(JOINT_ACCOUNT.search(item["text"]), f"{item['path']} mentions the joint account or its payment")
            if not item["folder"].startswith("country-guides/"):
                self.assertNotIn("Singapore", item["text"], f"{item['path']} mentions Singapore outside the country guides")


if __name__ == "__main__":
    unittest.main()
