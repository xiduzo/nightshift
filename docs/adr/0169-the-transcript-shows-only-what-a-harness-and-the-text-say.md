# 169. The transcript shows only what a harness and the text say

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The transcript of a step shows what an agent's harness sent: tool calls, text, code and the
tokens used. The harnesses differ. Codex passes a command as its argv. No harness says how
large its context window is. The transcript of a run of another Device follows it live, so
an entry can come late. Text and code come in pieces while a step runs, and their language
is a guess.

## Decision

1. **The open Gate comes from the step itself.** The transcript of a run of another Device
   may not have its gate entry yet. A step with a Gate and no outcome shows the answer form,
   also when the transcript has no open-gate entry.
2. **A command of a tool call may be a list of strings.** Codex passes the command as its
   argv. The row joins the parts with a space.
3. **The usage card has no bar for the context window.** It shows the tokens used, split
   into input, output and cache, with the cost. No harness says how large the window is.
4. **YAML needs 80 % of the lines.** A plain sentence such as "Note: read this" looks like
   YAML. The guess is YAML only when the text has at least 2 lines and at least 80 % of
   them point to YAML.
5. **ANSI text is tokenized line by line.** ANSI has no grammar state. Each line gets the
   same colours whether the text comes in one piece or streams.

## Consequences

- A person can answer a Gate of a run on another Device before its transcript entry comes.
- A new harness that sends a command in another shape needs its own case in `commandOf`.
- When a harness reports its context window, the usage card can get a bar.
- A lower share for YAML colours plain notes as YAML.

## Where

- `apps/web/src/features/runs/transcript/step-transcript.tsx`
- `apps/web/src/features/runs/transcript/tool-calls/tool-call-row.tsx`
- `apps/web/src/shared/usage/usage-context.tsx`
- `apps/web/src/shared/code/guess-language.ts`
- `apps/web/src/shared/code/highlighter.tsx`
