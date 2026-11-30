# 129. The knowledge brief is one module, and the first line of the index is its version

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

An agent is told about the knowledge of a project in several places: the session brief,
the tools, the index file and `nightshift mcp`. Text in many files drifts apart.

Two structure rules limit where a text can live. A package imports only from lower layers.
A mechanism imports no capability.

Each computer writes its own index of the knowledge. When the format of the lines changes,
an old index must not stay.

## Decision

1. **`knowledge/domain/brief.ts` holds what an agent is told about the knowledge.** The
   tools, the index and `nightshift mcp` read their text from it.
2. **Two texts stay out.**
   - By the layer rule: `flows/assistant/guide.ts` says what the `knowledge` field of a
     node does. That package sits below this one. It speaks to the assistant that writes a
     flow, not to the agent of a step.
   - By the direction rule: the rule and the field description of `learnings` are words of
     the step report. They sit with the field, its limit and its parse, in
     `session/step-report.ts`.
3. **The first line of the index is its format version.** `KNOWLEDGE_INDEX_INTRO` is that
   line. An index without it is written again. Change the line when the format of the
   lines changes, so each computer writes its index again.

## Consequences

- A change of the words of `KNOWLEDGE_INDEX_INTRO` makes every computer write its index
  again. Do not change it for style only.
- A change of the line format without a change of the intro leaves old indexes in place.
- A new text about the knowledge goes in the brief, unless one of the two rules forbids
  the import.

## Where

- `packages/agents/src/knowledge/domain/brief.ts`
- `packages/agents/src/session/step-report.ts`
