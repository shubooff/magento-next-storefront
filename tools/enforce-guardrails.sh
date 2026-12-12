#!/usr/bin/env bash
# Guardrails for unattended merges: the GitHub settings that only the owner can change
# (docs/GUARDRAILS.md, D-159, D-161; the steps and their order are issue #472).
#
# Run on the Mac, in iTerm, with gh signed in as shubooff (the repository's admin).
# Cloud sessions cannot run the write steps: their GitHub access refuses ruleset and environment
# changes. That refusal is what keeps these settings out of a session's reach.
#
#   tools/enforce-guardrails.sh status          what is set now (changes nothing)
#   tools/enforce-guardrails.sh bypass          nobody merges past the required checks
#   tools/enforce-guardrails.sh review-check    the Claude review becomes a required check
#   tools/enforce-guardrails.sh approve-check   guarded paths wait for the owner's Approve on GitHub
#
#   tools/enforce-guardrails.sh restore-bypass  emergency: admins may merge past the rules again
#   tools/enforce-guardrails.sh restore <file>  put back a saved copy of the ruleset
#
# Every write step first saves the ruleset to ~/.m2-guardrails/, so it can be put back.
# DRY_RUN=1 tools/enforce-guardrails.sh <step> prints what the step would send, and changes and
# saves nothing.
#
# This file is a guarded path itself (docs/GUARDRAILS.md): it runs with admin rights.
set -euo pipefail

R=shubooff/magento-next-storefront
RULESET=29038844        # the ruleset "main": Settings, Rules, Rulesets
ENVIRONMENT=owner-approval   # its required reviewer's Approve is the owner's OK (owner-approval.yml)
CHECK="owner approval"       # that workflow's last job, the check the ruleset requires
ACTIONS_APP=15368            # GitHub Actions, the app whose checks the ruleset accepts
BACKUPS="$HOME/.m2-guardrails"

# What "update a ruleset" takes: the ruleset as GitHub returns it, without the read-only fields.
BODY='{name, target, enforcement, conditions, bypass_actors, rules}'

get() { gh api "repos/$R/rulesets/$RULESET" --jq "$1"; }

need_admin() {
  local me admin
  me=$(gh api user --jq .login)
  admin=$(gh api "repos/$R" --jq .permissions.admin)
  if [ "$admin" != true ]; then
    echo "gh is signed in as $me, which is not an admin of $R. Sign in as shubooff." >&2
    exit 1
  fi
}

save() {
  [ "${DRY_RUN:-}" = 1 ] && return 0
  mkdir -p "$BACKUPS"
  local file
  file="$BACKUPS/ruleset-$(date +%Y%m%d-%H%M%S).json"
  get "$BODY" > "$file"
  echo "Saved the ruleset as it was: $file"
}

# Reads the new ruleset from stdin and sends it.
put() {
  local body
  body=$(cat)
  if [ "${DRY_RUN:-}" = 1 ]; then
    echo "DRY_RUN: nothing sent. The ruleset would become:"
    echo "$body"
    return 0
  fi
  echo "$body" | gh api -X PUT "repos/$R/rulesets/$RULESET" --input - > /dev/null
}

status() {
  echo "gh is signed in as: $(gh api user --jq .login)"
  echo
  echo "Ruleset main:"
  get '"  may merge past the rules: " + (if (.bypass_actors | length) == 0 then "nobody" else (.bypass_actors | map(.actor_type + " " + (.actor_id | tostring) + " (" + .bypass_mode + ")") | join(", ")) end)'
  get '.rules[] | select(.type == "pull_request").parameters | "  approvals every pull request needs: \(.required_approving_review_count)\n  review threads must be resolved: \(.required_review_thread_resolution)"'
  get '.rules[] | select(.type == "required_status_checks").parameters | "  required checks: " + (.required_status_checks | map(.context) | join(", ")) + "\n  branch must be up to date: \(.strict_required_status_checks_policy)"'
  echo
  echo "Environment $ENVIRONMENT (the Approve button for guarded paths):"
  # gh prints a refusal's body where the answer would be, so the answer is kept until gh has succeeded.
  local environment
  if environment=$(gh api "repos/$R/environments/$ENVIRONMENT" --jq '.protection_rules | map(select(.type == "required_reviewers")) | if length == 0 then "  no required reviewer: it holds nothing" else .[0] | "  required reviewers: " + (.reviewers | map(.reviewer.login) | join(", ")) + "\n  the one who started a run may approve it: \(.prevent_self_review | not)" end' 2> /dev/null); then
    echo "$environment"
  else
    echo "  none yet (or this session may not read environments)"
  fi
}

# With an empty bypass list GitHub refuses every merge whose required checks are not
# green on the head, for admins too. `restore-bypass` undoes it.
bypass() {
  need_admin
  save
  get "$BODY | .bypass_actors = []" | put
  [ "${DRY_RUN:-}" = 1 ] || echo "Done. May merge past the rules: $(get '.bypass_actors | length') actors."
}

restore_bypass() {
  need_admin
  save
  get "$BODY | .bypass_actors = [{actor_id: 5, actor_type: \"RepositoryRole\", bypass_mode: \"pull_request\"}]" | put
  [ "${DRY_RUN:-}" = 1 ] || echo "Done. Repository admins may merge pull requests past the rules again."
}

# Only once the review workflow on main is the gate of #431 (D-160): it reports `review` on
# every push (a required check that a second push never gets would hold every pull request
# forever), and no label skips it (GitHub counts a skipped job as a passed check).
review_check() {
  need_admin
  local workflow
  workflow=$(gh api -H "Accept: application/vnd.github.raw" "repos/$R/contents/.github/workflows/claude-code-review.yml")
  if ! grep -Eq '^[[:space:]]*types:.*synchronize' <<< "$workflow"; then
    echo "The review workflow on main does not run on later pushes yet. Merge the review gate pull request first (#431)." >&2
    exit 1
  fi
  if grep -q 'skip-review' <<< "$workflow"; then
    echo "The review workflow on main still has the skip-review label. Merge the review gate pull request first (#431)." >&2
    exit 1
  fi
  save
  get "$BODY | .rules |= map(if .type == \"required_status_checks\" then .parameters.required_status_checks |= (map(select(.context != \"review\")) + [{context: \"review\", integration_id: $ACTIONS_APP}]) else . end)" | put
  if [ "${DRY_RUN:-}" != 1 ]; then
    echo "Done. Required checks: $(get '.rules[] | select(.type == "required_status_checks").parameters.required_status_checks | map(.context) | join(", ")')"
    echo "A pull request opened before this needs one more push before it can merge."
  fi
}

# The Approve button for guarded paths (#475, D-161). Makes the environment whose required reviewer
# is whoever runs this (the owner), and adds its workflow's check to the required ones. Only once
# that check has passed on a pull request's head: a required check that never reports would hold
# every pull request forever.
approve_check() {
  need_admin
  local id login sha count passed=0 reviewers
  if ! gh api "repos/$R/contents/.github/workflows/owner-approval.yml" > /dev/null 2>&1; then
    echo "No owner-approval workflow on main yet. Merge its pull request first (#475)." >&2
    exit 1
  fi
  for sha in $(gh api "repos/$R/pulls?state=all&sort=updated&direction=desc&per_page=20" --jq '.[].head.sha'); do
    # A lookup that fails must not count as a passed check: only a number above 0 does.
    count=$(gh api "repos/$R/commits/$sha/check-runs?check_name=owner%20approval" --jq '[.check_runs[] | select(.conclusion == "success" and .app.slug == "github-actions")] | length' 2> /dev/null) || count=0
    if [[ "$count" =~ ^[0-9]+$ ]] && [ "$count" -gt 0 ]; then
      passed=1
      break
    fi
  done
  if [ "$passed" != 1 ]; then
    echo "None of the 20 latest pull requests carries a passed \"$CHECK\" check on its head." >&2
    echo "Push to an open pull request (or open one) now that the workflow is on main, then run this again." >&2
    exit 1
  fi
  id=$(gh api user --jq .id)
  login=$(gh api user --jq .login)
  if [ "${DRY_RUN:-}" = 1 ]; then
    echo "DRY_RUN: would make the environment $ENVIRONMENT with $login (id $id) as its required reviewer."
  else
    # No branch rule: the environment holds no secret, and the reviewer's Approve is all it is for.
    # prevent_self_review off: sessions push as the owner, so he is always the one who started the run.
    gh api -X PUT "repos/$R/environments/$ENVIRONMENT" --input - > /dev/null <<< "{\"reviewers\":[{\"type\":\"User\",\"id\":$id}],\"prevent_self_review\":false,\"deployment_branch_policy\":null}"
    reviewers=$(gh api "repos/$R/environments/$ENVIRONMENT" --jq '[.protection_rules[] | select(.type == "required_reviewers") | .reviewers[]] | length')
    if [ "$reviewers" != 1 ]; then
      echo "The environment $ENVIRONMENT has $reviewers required reviewers after the change, not 1. Nothing else was changed." >&2
      exit 1
    fi
    echo "The environment $ENVIRONMENT asks $login before its job runs."
  fi
  save
  get "$BODY | .rules |= map(if .type == \"required_status_checks\" then .parameters.required_status_checks |= (map(select(.context != \"$CHECK\")) + [{context: \"$CHECK\", integration_id: $ACTIONS_APP}]) else . end)" | put
  if [ "${DRY_RUN:-}" != 1 ]; then
    echo "Done. Required checks: $(get '.rules[] | select(.type == "required_status_checks").parameters.required_status_checks | map(.context) | join(", ")')"
    echo "A pull request that changes a guarded path now waits for your Approve: its page shows"
    echo "\"Review deployments\", and GitHub's phone app has the same button."
    echo "A pull request opened before the workflow was on main needs one more push before it can merge."
    echo "The way back, should a guarded pull request be unable to pass: $0 restore <the file saved above>."
  fi
}

restore() {
  need_admin
  local file=${1:-}
  if [ ! -f "$file" ]; then
    echo "Usage: $0 restore <file from $BACKUPS>" >&2
    exit 1
  fi
  save
  put < "$file"
  [ "${DRY_RUN:-}" = 1 ] || echo "Done. The ruleset is as saved in $file."
}

case "${1:-}" in
  status) status ;;
  bypass) bypass ;;
  review-check) review_check ;;
  approve-check) approve_check ;;
  restore-bypass) restore_bypass ;;
  restore) restore "${2:-}" ;;
  *)
    awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$0"
    exit 1
    ;;
esac
