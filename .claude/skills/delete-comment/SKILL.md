---
name: delete-comment
description: Remove code comments from a part of the repository. Classify each comment (tautology, stale, excuse, decision record), file an issue for each excuse, move each decision into an ADR, delete the comments and lower scripts/comment-debt.txt. Use when the person types /delete-comment, asks to remove or clean up comments, or when the comment check fails on a file you changed.
argument-hint: "[path ...] [--dry-run] [--no-issues] [--limit <comments>]"
---

# Delete comments

The repository bans comments in source files (`AGENTS.md`, "No comments").
`scripts/check-comments.ts` enforces the ban. `scripts/comment-debt.txt` lists
the files that still have comments. This skill removes comments and keeps
what they knew.

## Arguments

- `path ...`: files or folders, relative to the repository root. With no
  path, take the files of `scripts/comment-debt.txt`.
- `--dry-run`: classify and report. Change no file, file no issue.
- `--no-issues`: write the issue drafts in the report. Do not file them.
- `--limit <comments>`: stop the selection after about this many comments.
  Take whole files, in the order of the debt list.

Examples: `/delete-comment packages/time`,
`/delete-comment apps/web/src/features/inbox --dry-run`,
`/delete-comment --limit 500`.

## Procedure

1. Read the comments: `bun scripts/comments/digest.ts <path ...>`. Each entry
   is `[L<line>] <comment>` with the code after it. For more than about 600
   comments, write the digest to files of about 600 comments each and give
   each file to one read-only subagent. The lanes share no files.
2. Put each comment in one category:
   - **Tautology.** It repeats what the code, the names, the types or a test
     show. A description of what a function or a type does goes here. This
     is the default.
   - **Stale.** It names code, a file or a behavior that is gone or changed.
     Open the code to check a claim that looks doubtful.
   - **Excuse.** It lets a hacky or unfinished implementation stay, and the
     fix is ours to make: `TODO`, "for now", a swallowed error, a cast, a
     copy, a known deviation.
   - **Decision record.** It records an important and non-obvious decision:
     a limit outside our hands, a trade-off with its reason, a measured
     fact, an incident, an invariant that the code does not show. Be strict.
     Expect a few percent.
3. For each decision, find the doc that records it: `docs/adr/` and
   `docs/steering/`. If a doc records it, do nothing more for it.
4. With `--dry-run`, report the counts and the lists, then stop.
5. Write the ADRs for the decisions that no doc records. One ADR holds one
   decision, or the small decisions of one subject. Use the next free number
   in `docs/adr/` and the form of the newest ADR there: Status, Context,
   Decision, Consequences. Name the files that the decision governs. Follow
   the docs rules of `AGENTS.md`.
6. File the issues for the excuses: one issue for each vertical, with one
   checkbox for each hacky implementation. Each checkbox has the file, the
   line, the comment, the problem and the fix. Use
   `gh issue create --label enhancement`. The repository is public: put no
   secret and no client content in an issue. With `--no-issues`, put the
   drafts in the report.
7. Delete the comments: `bun scripts/comments/strip.ts <path ...>`. It keeps
   what a tool reads: `@ts-expect-error`, `biome-ignore`, `/// <reference`,
   `@__PURE__` and the `@filledBy` tag of a port.
8. Format the files: `bun biome check --write <path ...>`.
9. Fix what the removal breaks. An empty block that had only a comment is an
   excuse: file it, and make the block say what it does. A test that read a
   comment changes with it.
10. Lower the debt list: `bun scripts/check-comments.ts --update`. It never
    adds a file and never raises a count.
11. Run `bun scripts/check-comments.ts`, `bun scripts/check-budgets.ts`,
    `bun scripts/check-doc-paths.ts`, the types and the tests of the
    workspaces you changed.
12. Report: the comments in each category, the lines removed, the ADRs, the
    issues, and what stays on the debt list.

## Rules

- Never delete a decision before its ADR exists, or an excuse before its
  issue exists or its draft is in the report.
- Never add a line to `scripts/comment-debt.txt` and never raise a count.
- Do not edit generated code (`packages/ui/src/components`,
  `packages/ui-native/src/components/ui`). The check skips it.
- When you are not sure between tautology and decision, it is a decision.
