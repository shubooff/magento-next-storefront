#!/usr/bin/env python3
"""Keep GitHub issues in step with docs/ROADMAP.md (D-028).

Creates an issue for every roadmap task that has none, and updates the title-matched open
issue's body when the task's text changed (keeping the note an issue recreated from the archive
ends with). A closed issue is a done task's record and is never rewritten. It never closes,
reopens or deletes an issue: task status lives only in the issue state.

A new issue is also added to the GitHub Project "M2 Storefront" (D-046) with its Kind, Area
and Status set: Todo when its milestone is one of the current stage (WORKED below), Backlog otherwise.
Existing issues, their milestones and their project fields are left alone.

A new task's milestone follows from its section in the roadmap (milestone_for, D-229): a phase that is
still being finished keeps its own milestone, "## Phase 7 — …" goes to "Production", a "## Unscheduled — …"
pack to "Unscheduled", and everything else to "Bug fixes and improvements".

Usage:  python3 tools/sync_roadmap_issues.py          # apply
        python3 tools/sync_roadmap_issues.py --dry    # show what would change
"""
import glob, json, os, re, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = "shubooff/magento-next-storefront"
BASE = f"https://github.com/{REPO}/blob/main/"
PROJECT_OWNER, PROJECT_NUMBER = "shubooff", 3  # https://github.com/users/shubooff/projects/3
DRY = "--dry" in sys.argv

# The milestones since 2026-12-25 (D-229). WORKED is the current stage: its open issues are Todo.
CURRENT = "Bug fixes and improvements"
FINISHING = ("Phase 3 — CMS", "Phase 4 — Design")  # worked on until they are empty, then closed
QA_FINDINGS = "QA agent findings"  # the QA agent's confirmed findings; stays open when empty (D-246)
WORKED = (CURRENT, *FINISHING, QA_FINDINGS)
PRODUCTION, UNSCHEDULED = "Production", "Unscheduled"  # not worked on now


def gh(*args, stdin=None):
    r = subprocess.run(["gh", *args], capture_output=True, text=True, input=stdin)
    if r.returncode != 0:
        print("gh failed:", " ".join(args[:4]), r.stderr.strip()[:200])
    return r.stdout


def tasks():
    specs = {os.path.basename(f)[:2]: os.path.basename(f) for f in glob.glob(f"{ROOT}/docs/specs/*.md")}
    phase, phase_spec, out = None, None, []
    for line in open(f"{ROOT}/docs/ROADMAP.md").read().split("\n"):
        # Phases and the unscheduled packs (D-036); milestone_for says which milestone each one means.
        m = re.match(r"^## ((?:Phase \d+|Unscheduled) — .+)$", line)
        if m:
            phase, phase_spec = m.group(1).strip(), None
        elif line.startswith("## Later"):
            phase = None
        # An unscheduled pack names its own spec in its introduction: link it from every task there.
        if phase and phase.startswith("Unscheduled") and not line.startswith("- **"):
            link = re.search(r"\((specs/backlog/[^)]+\.md)\)", line)
            if link:
                phase_spec = link.group(1)
        m = re.match(r"^- \*\*((?:P\d|DS|GE|VP)-\d+) (.+?)\*\* ?(.*)$", line)
        if not (m and phase):
            continue
        tid, title, rest = m.group(1), m.group(2).rstrip(".").strip(), m.group(3).strip()
        desc, _, done = rest.partition("*Done when:*")
        nums = sorted(set(re.findall(r"[Ss]pecs? (\d\d)", line)))
        links = [f"- [docs/specs/{specs[n]}]({BASE}docs/specs/{specs[n]})" for n in nums if n in specs]
        if phase_spec:
            links.append(f"- [docs/{phase_spec}]({BASE}docs/{phase_spec})")
        links += [
            f"- [docs/ROADMAP.md]({BASE}docs/ROADMAP.md) (the task definition; this issue mirrors it)",
            f"- [docs/specs/00-conventions.md]({BASE}docs/specs/00-conventions.md), section 6: how to work a task",
        ]
        body = f"**Roadmap task {tid}** · {phase}\n\n{desc.strip() or title}\n\n"
        if done.strip():
            body += f"### Done when\n\n{done.strip()}\n\n"
        body += "### Read first\n\n" + "\n".join(links)
        body += ("\n\n---\nWhen closing this issue, add a comment saying how each check was verified: "
                 "unit test, browser test against local Magento, deployed preview, or manual.")
        # Labels: only those that help outside the project (D-046). Kind and Area are project fields.
        labels = []
        if "*Owner" in line or tid in ("P0-0", "P6-0", "P0-8", "DS-1", "DS-2"):
            labels.append("needs-owner")
        if tid in ("P0-0", "P6-0"):
            kind = "Owner"
        elif tid in ("P0-4", "P0-5", "P0-6", "P0-7", "P6-1", "P6-2", "P6-14") or title.startswith(("Proof", "Check")):
            kind = "Proof"
        else:
            kind = "Task"
        area = []
        if tid.startswith("DS"):
            area.append("Design")
        if "Shubo_" in line or "Magento" in title or tid in ("P0-2", "P7-1", "P6-14"):
            area.append("Magento")
        if not tid.startswith("DS") and tid not in ("P0-0", "P6-0", "P0-2", "P7-1", "P0-8", "GE-3"):
            area.append("Storefront")
        if tid in ("P0-3", "P1-11", "P7-6") or "continuous integration" in title.lower():
            area.append("CI")
        if (tid.startswith("VP") or tid in ("P0-5", "P1-14", "P6-3", "P7-1", "P7-2", "P7-3", "P7-5", "P7-12", "GE-3")
                or re.search(r"\b(Vercel|staging|firewall|production)\b", title, re.I)):
            area.append("Hosting")
        if tid in ("P0-0", "P0-8", "P6-0", "P7-11"):
            area.append("Docs")
        out.append({"id": tid, "title": f"{tid} {title}", "phase": phase, "body": body, "labels": labels,
                    "kind": kind, "area": area})
    return out


def gql(query, **variables):
    """Run a GraphQL query; its `data`, or None (with the reason printed) if the response has errors."""
    args = ["api", "graphql", "-f", f"query={query}"]
    for k, v in variables.items():
        args += ["-F" if isinstance(v, int) else "-f", f"{k}={v}"]
    out = gh(*args)
    try:
        d = json.loads(out) if out else {}
    except ValueError:
        return None
    if d.get("errors"):
        print("graphql:", "; ".join(e.get("message", "?") for e in d["errors"])[:300])
        return None
    return d.get("data")


def project():
    """The project's id and, per field name, its id and option ids; None if it cannot be read."""
    d = gql("""query($owner: String!, $number: Int!) { user(login: $owner) { projectV2(number: $number) {
        id fields(first: 50) { nodes {
          ... on ProjectV2SingleSelectField { id name options { id name } }
          ... on ProjectV2MultiSelectField { id name multiSelectOptions { id name } } } } } } }""",
            owner=PROJECT_OWNER, number=PROJECT_NUMBER)
    p = d and d["user"]["projectV2"]
    if not p:
        print(f"warning: project {PROJECT_OWNER}/{PROJECT_NUMBER} not readable (gh needs the `project` scope); "
              "new issues are not added to it")
        return None
    fields = {}
    for f in p["fields"]["nodes"]:
        if f:
            opts = f.get("options") or f.get("multiSelectOptions") or []
            fields[f["name"]] = (f["id"], {o["name"]: o["id"] for o in opts})
    return p["id"], fields


def add_to_project(proj, issue_url, values):
    """Add an issue to the project and set its single- and multi-select fields by option name.

    Returns False if any step failed (the reason is printed)."""
    pid, fields = proj
    num = int(issue_url.rstrip("/").rsplit("/", 1)[-1])
    d = gql("""query($owner: String!, $name: String!, $num: Int!) {
        repository(owner: $owner, name: $name) { issue(number: $num) { id } } }""",
            owner=REPO.split("/")[0], name=REPO.split("/")[1], num=num)
    issue = d and (d.get("repository") or {}).get("issue")
    if not issue:
        print(f"#{num} is not an issue in {REPO}")
        return False
    d = gql("""mutation($p: ID!, $c: ID!) { addProjectV2ItemById(input: {projectId: $p, contentId: $c}) {
        item { id } } }""", p=pid, c=issue["id"])
    item = d and ((d.get("addProjectV2ItemById") or {}).get("item") or {}).get("id")
    if not item:
        print(f"#{num} could not be added to the project")
        return False

    def set_field(name, value):
        fid, options = fields.get(name, (None, {}))
        wanted = value if isinstance(value, list) else [value]
        ids = [options[v] for v in wanted if v in options]
        if not fid or len(ids) != len(wanted):
            print(f"warning: project field {name} has no option for {value}; left unset on #{num}")
            return False
        val = ("{multiSelectOptionIds: [%s]}" % ", ".join(f'"{i}"' for i in ids) if isinstance(value, list)
               else '{singleSelectOptionId: "%s"}' % ids[0])
        d = gql(f"""mutation($p: ID!, $i: ID!, $f: ID!) {{ updateProjectV2ItemFieldValue(input: {{
            projectId: $p, itemId: $i, fieldId: $f, value: {val}}}) {{ projectV2Item {{ id }} }} }}""",
                p=pid, i=item, f=fid)
        if not (d and d.get("updateProjectV2ItemFieldValue")):
            print(f"warning: project field {name} not set on #{num}")
            return False
        return True

    ok = True
    for name, value in values.items():
        if value != []:
            ok = set_field(name, value) and ok
    # The project's "Item added to project" workflow sets Status to Todo, asynchronously after the add,
    # so it can overwrite the Status written above: read it back once and write it again if it changed.
    if "Status" in values and ok:
        time.sleep(5)
        d = gql("""query($i: ID!) { node(id: $i) { ... on ProjectV2Item {
            fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name } } } } }""",
                i=item)
        now = ((d or {}).get("node") or {}).get("fieldValueByName") or {}
        if now.get("name") != values["Status"]:
            print(f"#{num}: Status was {now.get('name')} after adding, set to {values['Status']} again")
            ok = set_field("Status", values["Status"])
    return ok


# The note an issue recreated from the archive ends with (WORKFLOW section 8); a body saved from
# GitHub's web page has \r\n line ends.
ARCHIVE_NOTE = re.compile(r"\r?\n\r?\n---\r?\nRecreated from the private archive's")
ISSUE_LIMIT = 5000


def own_body(body):
    """An issue's body without the archive note, with \n line ends."""
    m = ARCHIVE_NOTE.search(body)
    return (body[: m.start()] if m else body).replace("\r\n", "\n").strip()


def archive_note(body):
    """That note, kept when the body is rewritten; empty for an issue made here."""
    m = ARCHIVE_NOTE.search(body)
    return body[m.start():].replace("\r\n", "\n").rstrip() + "\n" if m else ""


def task_issues(existing):
    """Each task ID's issue: the one whose title starts with the ID. Where several do (a follow-up such
    as "P0-3 follow-up: …"), the task's own issue is the oldest, which the sync created first."""
    by_id = {}
    for i in sorted(existing, key=lambda i: i["number"], reverse=True):
        by_id[i["title"].split(" ")[0]] = i
    return by_id


def milestone_for(phase, open_milestones):
    """The milestone of a new task in the roadmap's section `phase` (D-229)."""
    if phase.startswith("Unscheduled"):
        return UNSCHEDULED
    if phase.startswith("Phase 7 "):
        return PRODUCTION
    return phase if phase in FINISHING and phase in open_milestones else CURRENT


def main():
    raw = gh("issue", "list", "--repo", REPO, "--state", "all", "--limit", str(ISSUE_LIMIT),
             "--json", "number,title,body,state")
    existing = json.loads(raw or "[]")
    if not existing:  # read as "no issue exists", it would create every task again
        sys.exit("The issues could not be read (the reason is printed above). Nothing was changed.")
    if len(existing) >= ISSUE_LIMIT:
        sys.exit(f"{len(existing)} issues read, the limit: raise ISSUE_LIMIT, or a task's issue may be missed")
    by_id = task_issues(existing)
    milestones = {m["title"] for m in json.loads(gh("api", f"repos/{REPO}/milestones?state=open&per_page=100") or "[]")}
    todo = tasks()
    # Before anything is written, and in a dry run too: every new task's milestone must be open.
    where = {t["id"]: milestone_for(t["phase"], milestones) for t in todo if t["id"] not in by_id}
    missing = sorted(set(where.values()) - milestones)
    if missing:
        sys.exit(f"Not open on GitHub, or the milestones could not be read: {', '.join(missing)}. Nothing was changed: "
                 "open the milestone, or change milestone_for (D-229).")
    proj = project()
    created = updated = 0
    for t in todo:
        cur = by_id.get(t["id"])
        if cur is None:
            milestone = where[t["id"]]
            values = {"Status": "Todo" if milestone in WORKED else "Backlog", "Kind": t["kind"], "Area": t["area"]}
            print("create", t["title"], "·", milestone, "·", ", ".join(f"{k}={'/'.join(v) if isinstance(v, list) else v}"
                                                      for k, v in values.items()))
            created += 1
            if DRY:
                continue
            args = ["issue", "create", "--repo", REPO, "--title", t["title"], "--body-file", "-",
                    "--milestone", milestone]
            for label in t["labels"]:
                args += ["--label", label]
            url = gh(*args, stdin=t["body"]).strip()
            if proj and url:
                add_to_project(proj, url, values)
            time.sleep(1.2)
        elif cur["state"] == "CLOSED":
            # A done task's issue is its record: never rewritten when the roadmap's text moves on.
            continue
        elif own_body(cur["body"]) != t["body"].strip() or cur["title"] != t["title"]:
            print("update", f"#{cur['number']}", t["title"])
            updated += 1
            if DRY:
                continue
            body = t["body"].strip() + archive_note(cur["body"])
            gh("issue", "edit", str(cur["number"]), "--repo", REPO, "--title", t["title"], "--body-file", "-",
               stdin=body)
            time.sleep(0.8)
    print(f"{'would create' if DRY else 'created'} {created}, {'would update' if DRY else 'updated'} {updated}")


if __name__ == "__main__":
    if unknown := [a for a in sys.argv[1:] if a != "--dry"]:
        sys.exit(f"Unknown: {' '.join(unknown)}. Only --dry is known; without it the tool writes to GitHub.")
    main()
