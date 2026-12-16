import contextlib
import io
import json
import re
import shutil
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest import mock

from _support import CASE_RECORDS, ROOT, contract_document, fixtures, read

import render_matrix
from gwm import derive_tables

STEP_IDS = ["c1.without", "c1.with", "c2.without", "c2.with", "c3.without", "c3.missing", "c3.connected", "c4.noiq",
            "c4.nofabric", "c4.fabric", "c5.without", "c5.with"]


class DataSheetTests(unittest.TestCase):
    def test_the_data_sheet_is_generated_from_the_current_sources(self):
        output, errors = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors):
            code = render_matrix.main(["--check"])
        self.assertEqual(code, 0, errors.getvalue())

    def test_check_fails_on_a_stale_sheet_and_rendering_fixes_it(self):
        directory = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, directory)
        sheet = directory / "demo-data-matrix.md"
        sheet.write_text("stale\n", encoding="utf-8")
        with mock.patch.object(render_matrix, "OUTPUT", sheet), contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(render_matrix.main(["--check"]), 1)
            self.assertEqual(sheet.read_text(encoding="utf-8"), "stale\n")
            self.assertEqual(render_matrix.main([]), 0)
            self.assertEqual(render_matrix.main(["--check"]), 0)
        self.assertEqual(sheet.read_text(encoding="utf-8"), render_matrix.render())

    def test_the_sheet_shows_the_story_numbers(self):
        text = render_matrix.render()
        for expected in (
                "| Headline sale price | — | 48,000,000.00 | 48.0 |",
                "| − Held back until March 2027 | §3.6 | 4,800,000.00 | 4.8 |",
                "| **Due to the seller at completion** | — | **31,200,000.00** | **31.2** |",
                "| `100-5820` | joint | CHF | Thomas Fischer (main), Elena Fischer (joint) | Zurich | 2018-03-12 |",
                "| `PAY-0328-02` | 2026-03-28 | `100-5820` | 6,200,000.00 | Contoso Industrial Group |",
                "| `CL-1001:PAY-0415-01` | `100-5820` | joint | 2026-04-15 | 2,000,000.00 | "
                "Elena Fischer (own account 100-4471) | no | Own transfer between the client's own accounts |",
                "| **Money from outside** (`money_from_outside`) | **31.2** |",
                "| Own transfer between her accounts, left out | 2.0 |",
                "| Difference | 0.0 |",
                "\"CHF 23.0m unexplained\"", "\"CHF 6.2m missing\"",
                "CHF 25.0m + CHF 6.2m (joint account) = CHF 31.2m = CHF 31.2m due; the CHF 2.0m own transfer is left "
                "out; CHF 4.8m held back until March 2027 (§3.6)",
                "looks valid until 12 Nov 2026", "it lapsed on 12 Aug 2026"):
            self.assertIn(expected, text)

    def test_the_sheet_lists_every_agent_step_once_in_order(self):
        text = render_matrix.render()
        self.assertEqual(re.findall(r"(?m)^\| `(c\d\.[a-z]+)` \|", text), STEP_IDS)

    def test_the_sheet_lists_the_corpus_by_folder_and_source(self):
        text = render_matrix.render()
        self.assertIn("| `bank-instructions/current` | `gwm-bank-instructions` | `CDG` | 4.0 | published |", text)
        self.assertIn("| `bank-instructions/archive` | not indexed | `CDG` | 3.2 | archived |", text)
        self.assertIn("| `country-guides/published` | `gwm-country-guides` (attached live, step 7) | `CG-SG` | 2.3 |", text)
        self.assertEqual(render_matrix.source_of("case-files/24-117"), "`gwm-case-files`")
        self.assertEqual(render_matrix.source_of("review-lessons/drafts"), "not indexed")


class SourceReadingTests(unittest.TestCase):
    def test_the_step_registry_is_read_from_the_app(self):
        as_of, steps = render_matrix.agent_steps()
        self.assertEqual(as_of, fixtures()["as_of_date"])
        self.assertEqual([step["id"] for step in steps], STEP_IDS)
        self.assertEqual({step["variant"] for step in steps}, {"with_iq", "no_fabric", "without_iq"})
        self.assertEqual({step["persona"] for step in steps}, {"Marco Brunner", "Sofia Keller", "Daniel Tan"})
        self.assertEqual({step["record"] for step in steps}, set(json.loads(CASE_RECORDS.read_text())["records"]))
        self.assertTrue(all(step["question"].endswith("?") or step["question"].endswith(".") for step in steps))
        self.assertIn("Is Elena Fischer's proof of address still valid", steps[2]["question"])

    def test_the_proof_of_address_is_valid_only_under_the_old_guide(self):
        values = render_matrix.facts(derive_tables(fixtures(), contract_document()), fixtures(),
                                     json.loads(CASE_RECORDS.read_text(encoding="utf-8")))
        self.assertEqual(values["proof"], date(2026, 5, 12))
        self.assertGreaterEqual(values["valid_until"]["3.2"], values["as_of"])
        self.assertLess(values["valid_until"]["4.0"], values["as_of"])

    def test_the_rehearsal_states_the_calculated_challenge_4_numbers(self):
        rehearsal = read(ROOT / "scenario" / "evals" / "rehearsal.v1.json")
        self.assertEqual(rehearsal["asOf"], fixtures()["as_of_date"])
        steps = {step["id"]: step for step in rehearsal["steps"]}
        values = render_matrix.facts(derive_tables(fixtures(), contract_document()), fixtures(), read(CASE_RECORDS))
        expected = {
            "c4.noiq": [values["price"], values["personal"], values["price"] - values["personal"]],
            "c4.nofabric": [values["due"], values["personal"], values["due"] - values["personal"]],
            "c4.fabric": [values["due"], values["personal"], values["joint"], values["own"],
                          values["holdback"]["amount_chf"]],
        }
        for step_id, amounts in expected.items():
            for amount in amounts:
                self.assertIn(render_matrix.millions(amount), steps[step_id]["outcome"], step_id)
        counted_twice = render_matrix.millions(values["personal"] + values["joint"] + values["own"])
        self.assertIn(counted_twice, json.dumps(steps["c4.fabric"]["mustNot"]))

    def test_dates_and_amounts_are_formatted_for_people(self):
        self.assertEqual(render_matrix.add_months(date(2026, 5, 12), 6), date(2026, 11, 12))
        self.assertEqual(render_matrix.add_months(date(2026, 8, 31), 6), date(2027, 2, 28))
        self.assertEqual(render_matrix.add_months(date(2026, 11, 30), 3), date(2027, 2, 28))
        self.assertEqual(render_matrix.add_months(date(2027, 12, 15), 1), date(2028, 1, 15))
        self.assertEqual([render_matrix.millions(value) for value in ("31200000.00", "48000000.00", "0.00", "31250000.00")],
                         ["31.2", "48.0", "0.0", "31.25"])
        self.assertEqual(render_matrix.day("2026-11-11"), "11 Nov 2026")
        self.assertEqual(render_matrix.chf("6200000.00"), "6,200,000.00")


if __name__ == "__main__":
    unittest.main()
