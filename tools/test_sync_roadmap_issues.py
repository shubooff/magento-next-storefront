#!/usr/bin/env python3
"""Unit tests of tools/sync_roadmap_issues.py: a new task's milestone and Status; no GitHub call is made.

Run:  python3 -m unittest discover -s tools -p 'test_*.py'
"""
import io, json, os, subprocess, sys, unittest
from contextlib import redirect_stdout
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sync_roadmap_issues as sync  # noqa: E402
from sync_roadmap_issues import CURRENT, milestone_for, tasks  # noqa: E402

OPEN = {"Bug fixes and improvements", "Phase 3 — CMS", "Phase 4 — Design", "Production", "Unscheduled"}


class MilestoneFor(unittest.TestCase):
    def test_a_phase_being_finished_keeps_its_own(self):
        for phase in ("Phase 3 — CMS", "Phase 4 — Design"):
            self.assertEqual(milestone_for(phase, OPEN), phase)

    def test_once_closed_it_goes_to_the_current_stage(self):
        self.assertEqual(milestone_for("Phase 4 — Design", OPEN - {"Phase 4 — Design"}), CURRENT)

    def test_the_other_sections(self):
        self.assertEqual(milestone_for("Phase 6 — Checkout, payment and delivery", OPEN), CURRENT)
        self.assertEqual(milestone_for("Phase 7 — Hardening and launch", OPEN), "Production")
        self.assertEqual(milestone_for("Unscheduled — Analytics pack", OPEN), "Unscheduled")

    def test_every_section_of_the_real_roadmap_leads_to_an_open_milestone(self):
        for t in tasks():
            self.assertIn(milestone_for(t["phase"], OPEN), OPEN, t["id"])


class Create(unittest.TestCase):
    """main() with GitHub stubbed: what a task without an issue is created with."""

    def run_main(self, phase, open_milestones=OPEN, first=None, dry=False,
                 issues='[{"number": 1, "title": "Other", "body": "", "state": "OPEN"}]'):
        calls = self.calls = []

        def gh(*args, stdin=None):
            calls.append(args)
            if args[:2] == ("issue", "list"):
                return issues
            if args[0] == "api":
                return json.dumps([{"title": t} for t in open_milestones])
            return "https://github.com/shubooff/magento-next-storefront/issues/9\n"

        def task(tid, phase):
            return {"id": tid, "title": f"{tid} New", "phase": phase, "body": "b", "labels": [], "kind": "Task", "area": []}

        found = ([task("P9-8", first)] if first else []) + [task("P9-9", phase)]
        add = mock.Mock(return_value=True)
        with mock.patch.multiple(sync, gh=gh, tasks=mock.Mock(return_value=found), add_to_project=add,
                                 project=mock.Mock(return_value=("P", {})), time=mock.Mock(), DRY=dry):
            with redirect_stdout(io.StringIO()):
                sync.main()
        created = [c for c in calls if c[:2] == ("issue", "create")]
        return created[0][created[0].index("--milestone") + 1], add.call_args.args[2]["Status"]

    def test_milestone_and_status(self):
        self.assertEqual(self.run_main("Phase 6 — Checkout, payment and delivery"), (CURRENT, "Todo"))
        self.assertEqual(self.run_main("Phase 4 — Design"), ("Phase 4 — Design", "Todo"))
        self.assertEqual(self.run_main("Phase 7 — Hardening and launch"), ("Production", "Backlog"))
        self.assertEqual(self.run_main("Unscheduled — Analytics pack"), ("Unscheduled", "Backlog"))

    def test_a_missing_milestone_stops_it_before_anything_is_written(self):
        for dry in (False, True):
            with self.assertRaises(SystemExit) as stop:
                self.run_main("Unscheduled — Analytics pack", OPEN - {"Unscheduled"}, first="Phase 4 — Design", dry=dry)
            self.assertIn("Unscheduled", str(stop.exception.code))
            self.assertEqual([c for c in self.calls if c[0] == "issue" and c[1] != "list"], [], dry)

    def test_an_unreadable_issue_list_stops_it(self):
        with self.assertRaises(SystemExit):
            self.run_main("Phase 4 — Design", issues="")
        self.assertEqual(len(self.calls), 1)

    def test_an_unknown_flag_stops_before_any_call(self):
        tool = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sync_roadmap_issues.py")
        run = subprocess.run([sys.executable, tool, "--help"], capture_output=True, text=True, env={"PATH": ""})
        self.assertEqual((run.returncode, run.stdout), (1, ""))
        self.assertIn("Unknown: --help", run.stderr)

    def test_unreadable_milestones_stop_it(self):
        with self.assertRaises(SystemExit):
            self.run_main("Phase 4 — Design", set(), dry=True)


if __name__ == "__main__":
    unittest.main()
