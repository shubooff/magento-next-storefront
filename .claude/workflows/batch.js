export const meta = {
  name: 'batch',
  description: 'Build a light-lane batch of issues: plan areas and merge order, build each in a worktree, review and fix each pull request',
  whenToUse: 'The coordinator runs a batch of small, independent light-lane issues (docs/WORKFLOW.md section 7). Args: {issues: [numbers], firstDecision?: number}. Never for Magento-lane work.',
  phases: [
    { title: 'Plan', detail: 'read the issues; group them into disjoint file areas; set the merge order' },
    { title: 'Build', detail: 'one worktree agent per group opens its pull request' },
    { title: 'Review', detail: 'a fresh /code-review high per pull request' },
    { title: 'Fix', detail: 'resolve the review threads and push' },
  ],
}

// args: { issues: [408, 409], firstDecision: 141 } — or a bare array of issue numbers.
const input = Array.isArray(args) ? { issues: args } : (args || {})
const issues = (input.issues || []).map(Number).filter(n => Number.isInteger(n) && n > 0)
if (!issues.length) throw new Error('batch: pass {issues: [numbers]}')

const PLAN = {
  type: 'object',
  properties: {
    groups: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          slug: { type: 'string', description: 'short kebab-case name for the branch' },
          issues: { type: 'array', items: { type: 'integer' } },
          area: { type: 'array', items: { type: 'string' }, description: 'files and folders this group owns' },
          decisions: { type: 'array', items: { type: 'string' }, description: 'D-numbers reserved for it, may be empty' },
          summary: { type: 'string' },
        },
        required: ['slug', 'issues', 'area', 'decisions', 'summary'],
      },
      description: 'in merge order',
    },
    refused: {
      type: 'array',
      items: {
        type: 'object',
        properties: { issue: { type: 'integer' }, reason: { type: 'string' } },
        required: ['issue', 'reason'],
      },
    },
  },
  required: ['groups', 'refused'],
}

const PR = {
  type: 'object',
  properties: {
    pr: { type: ['integer', 'null'] },
    branch: { type: 'string' },
    head: { type: 'string' },
    verified: { type: 'string', description: 'what was run and its result' },
    problems: { type: 'string', description: 'anything left undone; empty when none' },
  },
  required: ['pr', 'branch', 'head', 'verified', 'problems'],
}

const FIXED = {
  type: 'object',
  properties: {
    head: { type: 'string' },
    threadsOpen: { type: 'integer' },
    notes: { type: 'string' },
  },
  required: ['head', 'threadsOpen', 'notes'],
}

const BRANCH = `- Work only in this worktree. Start a branch from the latest origin/main: \`git fetch origin && git switch -c claude/<slug> origin/main\`.`

const RULES = `Project rules for this task (docs/WORKFLOW.md section 6):
- Touch only your area. Never edit docs/STATUS.md, the root CLAUDE.md, another group's area, magento/, Shubo_E2eFixtures or the fixture recordings.
- Set each issue to In progress, then In review: \`python3 tools/project_item.py <issue> --status "In progress"\`. Never set Done.
- Add your log entry as its own file, docs/log/<date>-<slug>.md (format in docs/log/README.md), saying how it was verified.
- Run \`corepack pnpm check:local --commit\` in storefront/ until it is green. CI checks the pull request.
- Open one pull request with "Closes #N" for each issue and how it was verified, ending with the line "🤖 Generated with [Claude Code](https://claude.com/claude-code)". Commits end with "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>".
- If the tools mcp__ccd_pr__bind_pr and mcp__ccd_pr__set_monitor are available, bind the pull request and turn Auto-fix on. If they are not, say so in "problems": the coordinator binds it.
- Never merge, never push to main, never print a secret or read .env files.`

phase('Plan')
const plan = await agent(
  `You plan a light-lane batch for this repository (read docs/WORKFLOW.md sections 2 and 7 first).
Issues: ${issues.map(n => '#' + n).join(', ')}. Read each with \`gh issue view <n>\` and find the files it would change.
- Refuse an issue that belongs in the Magento lane: one that changes magento/, Shubo_E2eFixtures, Shubo_Content or storefront/tests/fixtures/origin/, or needs local Magento to verify. Also refuse one that is closed, or too large for one pull request.
- Group the rest so no two groups share a file or folder. Issues that touch the same files go in one group.
- Order the groups for merging: the smallest and least shared first.
- Reserve decision numbers only for a group that will need one, counting from D-${input.firstDecision ?? '<the next free number after the last "## D-" heading in docs/DECISIONS.md>'}.
Return the plan; change nothing.`,
  { label: 'plan', phase: 'Plan', schema: PLAN },
)
if (!plan) throw new Error('batch: planning failed')
for (const r of plan.refused) log(`refused #${r.issue}: ${r.reason}`)
if (!plan.groups.length) return { groups: [], refused: plan.refused }

const others = g => plan.groups.filter(o => o !== g).map(o => `${o.slug}: ${o.area.join(', ')}`).join('; ') || 'none'

const results = await pipeline(
  plan.groups,
  (g, _, i) => agent(
    `Build issues ${g.issues.map(n => '#' + n).join(', ')} (${g.summary}).
Your area: ${g.area.join(', ')}. Other groups' areas, not yours: ${others(g)}.
Decision numbers you may use: ${g.decisions.join(', ') || 'none'}. Merge position ${i + 1} of ${plan.groups.length}.
Branch slug: ${g.slug}. Read each issue, the spec it names and the decisions it cites before you change anything.
${BRANCH}
${RULES}`,
    { label: `build:${g.slug}`, phase: 'Build', schema: PR, isolation: 'worktree' },
  ),
  (built, g) => {
    if (!built || !built.pr) return { built, review: null, g }
    return agent(
      `Review pull request #${built.pr} in this repository. Invoke the Skill tool with skill "code-review" and args "high --comment ${built.pr}". Do not edit, commit or push. Return one line per posted finding (file:line and a sentence), or "no findings".`,
      { label: `review:#${built.pr}`, phase: 'Review' },
    ).then(review => ({ built, review, g }))
  },
  ({ built, review, g }) => {
    // No review (skipped, or the agent died): the pull request is not merge-ready.
    if (!built || !built.pr || !review || /^no findings/i.test(review.trim())) return { g, built, review, fixed: null }
    return agent(
      `Pull request #${built.pr} (branch ${built.branch}) has review threads. Check out its branch in this worktree (\`git fetch origin && git switch ${built.branch}\`). Read every unresolved thread: \`gh api graphql\` on reviewThreads, with each thread's id.
For each thread, fix it or reply why not, then resolve it (the resolveReviewThread mutation). Run \`corepack pnpm check:local --commit\` in storefront/ until it is green, then commit and push to ${built.branch} only.
The review's own summary: ${review}
${RULES}`,
      { label: `fix:#${built.pr}`, phase: 'Fix', schema: FIXED, isolation: 'worktree' },
    ).then(fixed => ({ g, built, review, fixed }))
  },
)

const table = results.map((r, i) => {
  const g = plan.groups[i]
  if (!r || !r.built) return { order: i + 1, slug: g.slug, issues: g.issues, pr: null, state: 'build failed' }
  const head = r.fixed?.head || r.built.head
  const reviewed = Boolean(r.review)
  const open = r.fixed ? r.fixed.threadsOpen : reviewed && /^no findings/i.test(r.review.trim()) ? 0 : 'unknown'
  return {
    order: i + 1,
    slug: g.slug,
    issues: g.issues,
    pr: r.built.pr,
    head,
    threadsOpen: open,
    verified: r.built.verified,
    problems: [r.built.problems, r.fixed?.notes].filter(Boolean).join(' / '),
    state: !r.built.pr
      ? 'no pull request'
      : !reviewed
        ? 'not reviewed: run /code-review high --comment before merging'
        : open === 0
          ? 'waiting for CI, then merge in order'
          : 'threads open',
  }
})
log('The coordinator merges one at a time, in this order, once CI is green on each head (docs/WORKFLOW.md section 4).')
return { mergeOrder: table, refused: plan.refused }
