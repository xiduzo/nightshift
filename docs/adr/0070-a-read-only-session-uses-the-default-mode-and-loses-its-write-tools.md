# 70. A read-only session uses the default mode and loses its write tools

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A read-only session reads its working directory and never changes it. The assistant runs
this way in the Clone of a project
(ADR 67).

Three facts of the harnesses shape it:

- Plan mode on Claude Code runs no bridged tool. The step report and the tools of Night
  Shift would not work.
- The person has allow rules of their own on Claude Code, and `--permission-mode default`
  still applies them.
- pi asks no permission before it edits a file or runs a command. pi-acp starts the pi
  that `PI_ACP_PI_COMMAND` names, and it takes no arguments from Night Shift.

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
   It also names `Task` and `Agent`, because a subagent could write. ADR 35 adds `WebFetch`
   and `WebSearch`. A deny rule wins over the allow rules of the person. `Read`, `Glob`,
   `Grep` and the bridged tools stay.
4. **A read-only pi session starts pi through a script.** Night Shift cannot refuse a
   request that pi never makes. `piReadOnly` writes a script in a private temp folder. The
   script starts `pi` with `--tools read,grep,find,ls` and passes every argument on.
   `PI_ACP_PI_COMMAND` gets the path of the script. The cleanup removes the folder.

## Consequences

- A new harness must say what `default` means for a read-only session before the assistant
  can run on it.
- A new built-in Claude Code tool that writes or runs a command must go on
  `READ_ONLY_DISALLOWED`.
- When pi gets a new tool that only reads, add it to `PI_READ_TOOLS`. A tool that writes
  must never be on the list.
- The decision on plan mode can go when Claude Code runs bridged tools in plan mode. Point
  4 can go when pi asks permission or pi-acp takes arguments.

## Where

- `packages/agents/src/session/read-only.ts`
- `packages/agents/src/harness-drivers/claude-code/harness.ts`
- `packages/agents/src/harness-drivers/acp/pi.ts`
