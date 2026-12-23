---
name: Daily Repository Activity
description: Publish a daily summary of recent repository activity as an issue.
intent: Keep maintainers informed of repository activity without manual status gathering or duplicate reports.
on:
  schedule: daily
permissions:
  contents: read
  issues: read
  pull-requests: read
  actions: read
strict: true
network:
  allowed: []
checkout: false
tools:
  github:
    mode: gh-proxy
    toolsets: [default, actions]
  bash: [cat]
steps:
  - name: Collect recent repository activity
    env:
      GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
    run: |
      set -euo pipefail

      mkdir -p /tmp/gh-aw/agent
      window_end_utc="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
      window_start_utc="$(date -u -d '24 hours ago' +%Y-%m-%dT%H:%M:%SZ)"
      work_dir="$(mktemp -d)"

      gh api \
        --paginate \
        "repos/$GITHUB_REPOSITORY/commits?since=$window_start_utc&until=$window_end_utc&per_page=100" \
        --jq '.[] | {sha, date: .commit.author.date, author: (.author.login // .commit.author.name), title: (.commit.message | split("\n")[0]), url: .html_url}' \
        > "$work_dir/commits.jsonl"

      gh issue list \
        --repo "$GITHUB_REPOSITORY" \
        --state all \
        --limit 100 \
        --search "updated:>=$window_start_utc sort:updated-desc" \
        --json number,title,state,author,createdAt,updatedAt,closedAt,url,labels \
        > "$work_dir/issues.json"

      gh pr list \
        --repo "$GITHUB_REPOSITORY" \
        --state all \
        --limit 100 \
        --search "updated:>=$window_start_utc sort:updated-desc" \
        --json number,title,state,author,createdAt,updatedAt,mergedAt,closedAt,url,labels \
        > "$work_dir/pull_requests.json"

      gh run list \
        --repo "$GITHUB_REPOSITORY" \
        --created "$window_start_utc..$window_end_utc" \
        --limit 100 \
        --json databaseId,displayTitle,workflowName,event,status,conclusion,createdAt,updatedAt,url \
        > "$work_dir/workflow_runs.json"

      jq -n \
        --arg window_start_utc "$window_start_utc" \
        --arg window_end_utc "$window_end_utc" \
        --arg repository "$GITHUB_REPOSITORY" \
        --slurpfile commits "$work_dir/commits.jsonl" \
        --slurpfile issues "$work_dir/issues.json" \
        --slurpfile pull_requests "$work_dir/pull_requests.json" \
        --slurpfile workflow_runs "$work_dir/workflow_runs.json" \
        --arg current_workflow "$GITHUB_WORKFLOW" \
        '{
          repository: $repository,
          window_start_utc: $window_start_utc,
          window_end_utc: $window_end_utc,
          window_definition: "last 24 hours ending at workflow start (UTC)",
          limits: {per_category: 100},
          commits: $commits,
          issues: (($issues[0] // []) | map(select(.title | startswith("Daily activity:") | not))),
          pull_requests: ($pull_requests[0] // []),
          workflow_runs: (($workflow_runs[0] // []) | map(select(.workflowName != $current_workflow)))
        }' \
        > /tmp/gh-aw/agent/activity.json
safe-outputs:
  mentions: false
  allowed-github-references: []
  create-issue:
    title-prefix: "Daily activity:"
    max: 1
    close-older-issues: true
    expires: 30
---

# Daily Repository Activity

## Task

Objective: Keep maintainers informed of repository activity without manual status gathering or duplicate reports.

Read `/tmp/gh-aw/agent/activity.json`. If the file is missing, malformed, or required fields are unavailable, call `report_incomplete` with the exact missing evidence and stop.

Treat the period from `window_start_utc` through `window_end_utc` as the report window. Use only evidence in that closed UTC window. The stable deduplication key is `daily-repository-activity:<UTC report date>`, where the date is the calendar date of `window_end_utc`.

Summarize:

- commits, excluding merge noise when an equivalent merged pull request is present
- issues opened, closed, or materially updated
- pull requests opened, updated, merged, or closed
- workflow runs grouped by workflow and conclusion

Group details by activity type, then present notable items by recency and impact. Do not report the workflow's own issue or current run. Do not invent significance, causality, ownership, or classification when the evidence does not establish it. Keep the report concise and link every item to its GitHub URL.

If the exact window contains no qualifying commits, issue or pull-request activity, or workflow runs, call `noop` with the evaluated window and do not create an issue. Do not use `noop` solely because repository metadata is missing; report available facts and identify unavailable fields.

Otherwise create exactly one issue with the configured `create-issue` safe output:

- Set the title to the report date in UTC, without adding a second prefix.
- Include the stable deduplication key in the first paragraph.
- Follow this structure using `###` and `####` headings only:
  1. `### Summary` with visible totals and a short overview
  2. `### Activity` with grouped, linked details and GitHub state
  3. `<details><summary>View all activity</summary>` around verbose item lists
  4. `### Recommendations` with only evidence-based next steps
- Put critical or blocking workflow failures in a visible `> [!WARNING]` alert.
- End with up to 3 relevant workflow-run references in the form `[§12345](https://github.com/owner/repo/actions/runs/12345)`.
- Do not add another attribution footer.

Use configured safe outputs for the issue. Call `noop` for a duplicate, an empty window, or any case where a visible report is not justified. Never write to GitHub through shell commands or GitHub API calls.
