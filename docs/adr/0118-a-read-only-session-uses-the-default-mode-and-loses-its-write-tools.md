# 118. A read-only session uses the default mode and loses its write tools

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A read-only session reads its working directory and never changes it. The assistant runs
this way in the Clone of a project.

Plan mode looks like the fit, but it is not. Plan mode on Claude Code runs no bridged tool.
The step report and the tools of Night Shift would not work.

The permission mode `default` is not enough on Claude Code. The person has allow rules of
their own, and `--permission-mode default` still applies them.

## Decision

1. **The permission mode is `default`, never `plan`.** `readOnlyInput` sets it. It also
   removes the CLI tools, their launchers and the artifact tool from the input.
2. **Each harness gives `default` its own meaning.**
   - Codex: its `read-only` sandbox. The operating system stops every write.
   - OpenCode: only the read permissions are allowed. Every other permission is denied.
   - Grok Build: a read-only sandbox policy.
   - ACP agents: Night Shift refuses every permission request.
   - Claude Code: the harness also removes the write and shell tools, and loads no MCP
     server but the one of Night Shift.
3. **Claude Code gets deny rules.** `--disallowedTools` names every built-in tool that
   writes a file or runs a command: `Bash`, `Edit`, `MultiEdit`, `NotebookEdit` and `Write`.
   It also names `Task` and `Agent`, because a subagent could write. A deny rule wins over
   the allow rules of the person. `Read`, `Glob`, `Grep` and the bridged tools stay.

## Consequences

- A new harness must say what `default` means for a read-only session before the assistant
  can run on it.
- A new built-in Claude Code tool that writes or runs a command must go on
  `READ_ONLY_DISALLOWED`.
- ADR 35 records that the deny list also names `WebFetch` and `WebSearch`.
- The decision on plan mode can go when Claude Code runs bridged tools in plan mode.

## Where

- `packages/agents/src/session/read-only.ts`
- `packages/agents/src/harness-drivers/claude-code/harness.ts`
