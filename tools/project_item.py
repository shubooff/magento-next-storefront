#!/usr/bin/env python3
"""Put an issue in the GitHub Project "M2 Storefront" and set its fields (D-046).

Adds the issue to the project if it is not there yet (adding twice is harmless), then sets
only the fields given. Option names are the project's: see CLAUDE.md, "Issues and the project".

Usage:  python3 tools/project_item.py 140 --status "In review"
        python3 tools/project_item.py 141 --status Todo --kind Bug --area Storefront,Magento
"""
import argparse, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sync_roadmap_issues import REPO, add_to_project, project  # noqa: E402

parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
parser.add_argument("issue", type=int)
parser.add_argument("--status", choices=["Backlog", "Todo", "In progress", "In review"],
                    help="Done is not offered: the project's workflows set it, and setting it closes the issue")
parser.add_argument("--kind", help="Task, Proof, Bug, Owner, Chore")
parser.add_argument("--area", help="comma-separated: Storefront, Magento, Design, Docs, CI, Hosting")
a = parser.parse_args()

values = {}
if a.status:
    values["Status"] = a.status
if a.kind:
    values["Kind"] = a.kind
if a.area:
    values["Area"] = [x.strip() for x in a.area.split(",") if x.strip()]
proj = project()
if not proj:
    sys.exit(1)
if not add_to_project(proj, f"https://github.com/{REPO}/issues/{a.issue}", values):
    sys.exit(1)
print(f"#{a.issue}:", ", ".join(f"{k}={'/'.join(v) if isinstance(v, list) else v}" for k, v in values.items())
      or "added")
