# 103. A node schema rules out what a run cannot do

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The schemas of the nodes are in `flows`. Three of them hold a limit that the type alone
does not explain.

- In a test run, a pinned or a skipped node runs a stand-in that gives an outcome
  (ADR 27). A Call can end with `stopped`.
- A lease (ADR 7) and a service (ADR 9) are held for a scope: the run, or a named
  Section. A person names a Section, and a Section may be called "run".
- A Value node can be made by a model. Night Shift asks for it with `chat()` of TanStack
  AI, which holds the answer to a JSON Schema. Only a decider with a text adapter can do
  that.

## Decision

1. **A stand-in never ends `stopped`.** `standInOutcomes` gives the own outcomes of the
   node (`nodeOutcomes`) without `stopped`. A stand-in that ends `stopped` would stop the
   run.
2. **The scope of a Section is an object, not a bare id.** `holdScopeSchema` is `"run"` or
   `{ section }`. A bare id could not tell the run from a Section with the id "run".
3. **Only a decider with a text adapter makes a Value.** They are OpenRouter, OpenAI,
   Ollama and an OpenAI-compatible server (`valueDeciderNameSchema`). TypeSafe, Ollaya and
   OpenJev are decision models only. They answer choice, score and yes or no questions,
   never with data. OpenRouter is the default for a new Value node.

## Consequences

- A test run cannot pin or skip a Call to the outcome `stopped`.
- A scope as a bare string would make a Section with the id "run" mean the whole run.
- A new decider joins `valueDeciderNameSchema` only when it has a TanStack AI text
  adapter.

## Where

- `packages/flows/src/flow/node/node.ts`
- `packages/flows/src/nodes/base/base.ts`
- `packages/flows/src/nodes/shape/value.ts`
