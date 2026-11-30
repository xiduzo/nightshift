# 113. The GitHub recipe reads one page of sub-issues

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A GitHub recipe gives a list source: one parent issue with its sub-issues and their
"blocked by" links. GitHub allows 100 sub-issues for each issue.

## Decision

The query reads `subIssues(first: 100)` and has no paging. One page holds every sub-issue
that an issue can have.

## Consequences

- The recipe needs one request for the sub-issues of a parent.
- When GitHub raises the limit of 100, the query needs paging. Without it the list loses
  the sub-issues after the first 100.
- The query reads the first 30 labels and the first 50 "blocked by" links of a sub-issue.
  A sub-issue with more loses the rest.

## Where

- `packages/flows/src/recipes/github.ts`
