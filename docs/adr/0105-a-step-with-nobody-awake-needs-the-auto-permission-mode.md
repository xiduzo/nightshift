# 105. A step with nobody awake needs the auto permission mode

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

An Agent Profile has a permission mode for Claude Code: `default`, `acceptEdits`, `auto`,
`bypassPermissions` or `plan`. In a run with nobody awake, no person approves an action.

`acceptEdits` approves file edits only. Every shell command is refused in a run with
nobody awake.

## Decision

`auto` is the mode for a step that must run commands with nobody awake. In `auto`, the
classifier of Claude Code approves safe actions, such as a run of the tests. The schema
keeps `acceptEdits` as a mode for a step that only edits files.

## Consequences

- A step on a profile with `acceptEdits` cannot run a shell command at night, such as a
  run of the tests.
- The decision follows Claude Code. It can change when `acceptEdits` approves commands, or
  when `auto` changes what it approves.

## Where

- `packages/flows/src/nodes/harness/harness.ts`
