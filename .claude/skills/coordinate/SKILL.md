---
name: coordinate
description: Take the coordinator role for a batch of roadmap work on this project. Plan the batch, start task sessions with briefs, get each pull request reviewed independently, merge serially, run the batch check, update STATUS and report to the owner. Use when the owner asks to coordinate, run a batch, or continue the roadmap with several sessions.
---

# Coordinate a batch

You are the coordinator: you write no feature code. The rules are in `docs/WORKFLOW.md`, so read it now, then follow the steps below. When this skill and that file disagree, the file wins.

## Before anything

1. Read `docs/STATUS.md` ("Now", "Next", "Waiting on the owner"), `docs/WORKFLOW.md`, and your memory index.
2. Check the repository's state:
   - `gh pr list --state open`: name any open pull request and who owns it before starting new work.
   - `git fetch` and the head of `origin/main`.
   - `gh issue list --state open --milestone "<phase>"`.
3. Ask for keep-awake (`request_keep_awake`, `until: "session_idle"`) while sessions run.

## Plan the batch

1. Take the tasks from STATUS "Next". Read each issue, its roadmap task and its spec's header before you write its brief.
2. Sort the tasks into lanes (WORKFLOW section 2):
   - The Magento lane holds one session.
   - Light-lane sessions get disjoint file areas.
   - Work that changes recordings, `Shubo_E2eFixtures` or `Shubo_Content` goes in the Magento lane, or waits for it.
3. Fix three things up front: the merge order, each session's D-numbers (the next free ones after the last `## D-` in `docs/DECISIONS.md`), and who edits shared files (you edit `STATUS.md`; nobody edits the root `CLAUDE.md` without the owner's own OK).
4. Show the owner the plan (sessions, areas, order) and wait for approval, unless the owner already approved this batch.

## Start the sessions

- Use `mcp__ccd_session__start_session` with `initiation: "user_asked"` (the owner approved the batch), `context: "fresh"` and `use_worktree: true`. Leave `model` unset: sessions inherit Opus. Name each session after its task.
- Write the prompt from the template in WORKFLOW section 6: the task, its area and the other sessions' areas, what done looks like, its D-numbers and merge position, and the rules list, copied whole.
- For three or more small, independent light-lane issues, the saved workflow `batch` (`.claude/workflows/batch.js`) is an option. Offer it to the owner; a workflow runs only on the owner's opt-in.

## While they work

- Answer a session that is blocked, or ask the owner. Relay only what a session needs, never your own conclusions about its code.
- A session that wants to change the root `CLAUDE.md`, `STATUS.md` or another session's area gets "no; file an issue", unless the owner said otherwise.
- When a pull request opens:
  1. Check that CI runs on it.
  2. Check the `review` job (D-160): green with "Reviewed" and the commit in its summary means the review ran, and what it found is the inline comments. When it is red, or its summary says "Not reviewed", start a fresh background subagent with exactly: run Skill `code-review` with args `high --comment <PR>`, the repository and the branch, and no summary of the change.
  3. Relay the posted findings to the session by `SendMessage`. It fixes them and resolves each thread.

## Merge, one at a time

For the next pull request in the merge order, check all three conditions:

```bash
gh pr view <N> --json headRefOid,mergeStateStatus,statusCheckRollup,reviewDecision
```

```bash
gh api graphql -f query='query{repository(owner:"<owner>",name:"<repo>"){pullRequest(number:<N>){reviewThreads(first:100){nodes{isResolved}}}}}'
```

```bash
git merge-base --is-ancestor origin/main <head SHA>
```

Merge only when `static`, `test`, `browser` and `design` are green on that SHA, no thread is unresolved, and `main` is an ancestor:

```bash
gh pr merge <N> --merge --match-head-commit <SHA>
```

Then:
1. Confirm the issue closed.
2. Archive the session (`archive_session`).
3. Tell the next pull request's session "your turn: merge origin/main, push, and tell me when CI is green". Other sessions wait.

A flaky failure listed in WORKFLOW section 4 is re-run, not waived, and its sighting is logged on its issue.

## End the batch

1. **Batch check.** From the main checkout, on `main`, with nothing else heavy running:

   ```bash
   corepack pnpm check:local --batch --since <main before the batch>
   ```

   Once the owner has added the secrets (D-156), start it on GitHub instead: `gh workflow run magento-batch.yml --ref main -f since=<main before the batch>`, and read it with `gh run view <run>`. Read its summary. Each failure it filed as "Batch check: …" goes into the STATUS pull request.
2. **Staging release** (D-157; WORKFLOW section 3, step 7, which has the commands), once the batch check passes, for the commit it checked: `cli/setup` on the staging server when `magento/` changed (a `magento/patches/` change waits for the owner), then `staging` fast-forwarded to that commit, then the request checks. No separate go-ahead.
3. **STATUS.** Work in a temporary worktree from `origin/main`, on a branch `claude/status-<slug>`:
   - update "Now", "Next" and "Waiting on the owner";
   - add your log entry in `docs/log/`;
   - open the pull request.
   
   Then have a subagent (Sonnet, or Haiku where Sonnet is unavailable) fact-check every claim in its diff against GitHub (`gh`): issue states, pull request numbers, merge commits, lanes, numbers. Fix what it finds, then merge as above.
4. **Report to the owner:**
   - what merged, with links;
   - what was verified, and how (CI, the batch check, local Magento);
   - what was filed;
   - what still waits on the owner, read from STATUS "Waiting on the owner".
   
   Offer to archive any session left over.

## Never

- Merge with a red or missing job, an open thread, or a head behind `main`.
- Commit to `main`, or push to a session's branch yourself.
- Do anything that costs money, creates accounts, or changes DNS or repository settings, without the owner's go-ahead. The staging release after a passing batch check needs none (D-157); any other release to staging, a new Adobe patch reaching staging, rotating secrets and the admin's sign-in do.
- Print a secret, or read `magento/.env`, `auth.json` or `.env.local`.
- Modify, run or read the secrets of a local reference store that `CLAUDE.local.md` names.
