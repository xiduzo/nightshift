# 130. The translator reads the raw messages of a harness beside the chunks

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The translator turns the TanStack AI stream of a harness session into `AgentEvent` values.
The stream has AG-UI chunks. The AG-UI translation of the adapters drops facts that Night
Shift needs:

- For Claude Code: `rate_limit_event`, the `error` field of an assistant message and the
  `is_error` of the result. Usage-limit detection needs them.
- The messages of a subagent.
- The updates of the to-do list of Codex. The adapter opens the call on `item.started` and
  closes it on `item.completed`. Codex sends `item.completed` only at the end of the turn.
  The adapter drops `item.updated`.
- The input of an OpenCode tool call. OpenCode opens a call on its first, empty update, so
  the `TOOL_CALL_END` of the adapter carries no input yet.

The loop guard counts a tool call with the same input as the same call again.

## Decision

1. **Two inputs feed one translator.** The chunks come through `push`. The raw harness
   messages come through `observeSdk`, tapped from the provider log of the adapter. A
   `HarnessProfile` says how to read the raw messages of one harness.
2. **The Claude Code profile reads the raw stream-json.** It reads the three usage-limit
   facts. It adds up the usage so far over the model calls. It reads the messages of a
   subagent, and each event carries `parentToolCallId`.
3. **Raw events are queued.** They arrive while the chunk stream is quiet. `push` and
   `finish` send them first, and `drain` sends them in between.
4. **A reader of the raw Codex events sends each to-do update.** Each update is a `tool-end`
   with the whole new list.
5. **A list or a plan that equals the last one sends nothing.** The loop guard would count
   it as the same call again. This holds for the to-do list of Codex and for the plan of an
   ACP agent.
6. **OpenCode tool input comes from the raw messages.** With `toolInputFromSignals`, the
   translator emits `tool-end` together with the result, with the input from `toolInputs`.
7. **A valid report with an error result still counts, unless it was refused.** The agent
   sent the report, and only its delivery failed. The tool events are emitted with
   `isError`, and the `report` event follows them.
8. **No ciphertext goes out.** Redacted thinking never reaches a chunk, and
   `REASONING_ENCRYPTED_VALUE` chunks are dropped.

## Consequences

- A new harness needs a profile when its adapter drops a fact that Night Shift needs.
- An update of an adapter can change the provider log. The profiles read it, so they must
  be checked then.
- Without point 5, a long step that repeats its plan trips the loop guard.
- A point can go when its adapter carries the fact in a chunk.

## Where

- `packages/agents/src/session/translate.ts`
- `packages/agents/src/session/harness-profile.ts`
- `packages/agents/src/harness-drivers/claude-code/profile.ts`
- `packages/agents/src/harness-drivers/codex/harness.ts`
