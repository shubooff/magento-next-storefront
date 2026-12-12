#!/usr/bin/env bash
# Guardrails for unattended merges: the GitHub settings that only the owner can change
# (docs/GUARDRAILS.md, D-159; the steps and their order are issue #472).
#
# Run on the Mac, in iTerm, with gh signed in as shubooff (the repository's admin).
# Cloud sessions cannot run the write steps: their GitHub access refuses ruleset and
# collaborator changes. That refusal is what keeps these settings out of a session's reach.
#
#   tools/enforce-guardrails.sh status          what is set now (changes nothing)
#   tools/enforce-guardrails.sh bypass          step 1: nobody merges past the required checks
#   tools/enforce-guardrails.sh approver        step 2: invite the account that approves guarded changes
#   tools/enforce-guardrails.sh codeowners      step 4: guarded paths need that account's approval
#   tools/enforce-guardrails.sh review-check    step 7: the Claude review becomes a required check
#
#   tools/enforce-guardrails.sh restore-bypass  emergency: admins may merge past the rules again
#   tools/enforce-guardrails.sh restore <file>  put back a saved copy of the ruleset
#
# Every write step first saves the ruleset to ~/.m2-guardrails/, so it can be put back.
# DRY_RUN=1 tools/enforce-guardrails.sh <step> prints what the step would send and changes nothing.
#
# This file is a guarded path itself (.github/CODEOWNERS): it runs with admin rights.
set -euo pipefail

R=shubooff/magento-next-storefront
RULESET=29038844        # the ruleset "main": Settings, Rules, Rulesets
APPROVER=nshubitidze    # the owner's second account. Sessions act as shubooff, and GitHub
                        # lets nobody approve their own pull request.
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
  get '.rules[] | select(.type == "pull_request").parameters | "  code owner approval required: \(.require_code_owner_review)\n  approval dropped by a new push: \(.dismiss_stale_reviews_on_push)\n  approvals every pull request needs: \(.required_approving_review_count)\n  review threads must be resolved: \(.required_review_thread_resolution)"'
  get '.rules[] | select(.type == "required_status_checks").parameters | "  required checks: " + (.required_status_checks | map(.context) | join(", ")) + "\n  branch must be up to date: \(.strict_required_status_checks_policy)"'
  echo
  echo "CODEOWNERS on main:"
  local errors
  if errors=$(gh api "repos/$R/codeowners/errors" --jq '.errors | length' 2> /dev/null); then
    echo "  present, $errors errors"
  else
    echo "  none yet"
  fi
  echo
  echo "Approver $APPROVER:"
  if gh api "repos/$R/collaborators/$APPROVER" > /dev/null 2>&1; then
    echo "  collaborator, permission: $(gh api "repos/$R/collaborators/$APPROVER/permission" --jq .permission)"
  elif gh api "repos/$R/invitations" --jq '.[].invitee.login' 2> /dev/null | grep -qx "$APPROVER"; then
    echo "  invited, not accepted yet: https://github.com/$R/invitations"
  else
    echo "  not a collaborator (or this session may not read collaborators)"
  fi
}

# Step 1. With an empty bypass list GitHub refuses every merge whose required checks are not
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

# Step 2. A code owner needs write access, or GitHub ignores its line in CODEOWNERS.
approver() {
  need_admin
  if gh api "repos/$R/collaborators/$APPROVER" > /dev/null 2>&1; then
    echo "$APPROVER is already a collaborator."
    return 0
  fi
  if [ "${DRY_RUN:-}" = 1 ]; then
    echo "DRY_RUN: would invite $APPROVER as a collaborator."
    return 0
  fi
  gh api -X PUT "repos/$R/collaborators/$APPROVER" -f permission=push > /dev/null
  echo "Invited. Sign in to GitHub as $APPROVER and accept: https://github.com/$R/invitations"
  echo "Never connect $APPROVER to Claude: the approval counts only while Claude cannot give it."
}

# Step 4. Refuses until CODEOWNERS is on main, valid, and names an approver with write access.
codeowners() {
  need_admin
  local errors permission
  if ! errors=$(gh api "repos/$R/codeowners/errors" --jq '.errors | length' 2> /dev/null); then
    echo "No CODEOWNERS file on main yet. Merge the guarded paths pull request first (step 3, #470)." >&2
    exit 1
  fi
  if [ "$errors" != 0 ]; then
    echo "CODEOWNERS on main has errors, so GitHub would ignore those lines:" >&2
    gh api "repos/$R/codeowners/errors" --jq '.errors[] | "  line \(.line): \(.message)"' >&2
    exit 1
  fi
  if ! gh api -H "Accept: application/vnd.github.raw" "repos/$R/contents/.github/CODEOWNERS" | grep -q "@$APPROVER"; then
    echo ".github/CODEOWNERS on main does not name @$APPROVER." >&2
    exit 1
  fi
  permission=$(gh api "repos/$R/collaborators/$APPROVER/permission" --jq .permission)
  case "$permission" in
    write | maintain | admin) ;;
    *)
      echo "$APPROVER has no write access yet (permission: $permission). Run 'approver' and accept the invitation." >&2
      exit 1
      ;;
  esac
  save
  get "$BODY | .rules |= map(if .type == \"pull_request\" then .parameters.require_code_owner_review = true | .parameters.dismiss_stale_reviews_on_push = true else . end)" | put
  if [ "${DRY_RUN:-}" != 1 ]; then
    echo "Done. A pull request that changes a path in CODEOWNERS now needs $APPROVER's approval,"
    echo "and a push after the approval drops it. Other pull requests still need no approval."
    echo "Next, step 5: a session checks on the next guarded pull request that GitHub really holds it."
  fi
}

# Step 7. Only once the review workflow on main reports `review` on every push: a required
# check that a second push never gets would hold every pull request forever.
review_check() {
  need_admin
  if ! gh api -H "Accept: application/vnd.github.raw" "repos/$R/contents/.github/workflows/claude-code-review.yml" | grep -q "synchronize"; then
    echo "The review workflow on main does not run on later pushes yet. Merge the review gate pull request first (step 6, #431)." >&2
    exit 1
  fi
  save
  get "$BODY | .rules |= map(if .type == \"required_status_checks\" then .parameters.required_status_checks |= (map(select(.context != \"review\")) + [{context: \"review\", integration_id: 15368}]) else . end)" | put
  if [ "${DRY_RUN:-}" != 1 ]; then
    echo "Done. Required checks: $(get '.rules[] | select(.type == "required_status_checks").parameters.required_status_checks | map(.context) | join(", ")')"
    echo "A pull request opened before this needs one more push before it can merge."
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
  approver) approver ;;
  codeowners) codeowners ;;
  review-check) review_check ;;
  restore-bypass) restore_bypass ;;
  restore) restore "${2:-}" ;;
  *)
    awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$0"
    exit 1
    ;;
esac
