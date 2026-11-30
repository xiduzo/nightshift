# 116. A chat model answers a Decision as one choice held to a schema

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

`decide()` of TanStack AI takes an evaluate adapter. The deciders differ in what they
ship:

- TypeSafe and Ollaya ship an evaluate adapter only: choice, score and yes/no questions.
  They cannot answer with data.
- `@tanstack/ai-ollama` ships a text adapter only. So do OpenAI-compatible servers.
- The `/v1/systemone` of Ollama answers only its llama.cpp decision models, not a chat
  model.
- `@tanstack/ai` has no helper that turns a text adapter into an evaluate adapter.
- The OpenAI SDK wants an API key. A Model Profile can have an address without one, for
  example an OpenJev `/v1/decisions` (ADR 5).

## Decision

1. **`ChatEvaluateAdapter` makes a chat model a decision model.** It asks each choice
   question as one `chat()` call. The call is held to a JSON Schema with one field: an
   enum of the option keys. The server constrains the answer to the options, and TanStack
   parses it.
2. **A chat model gives no probabilities.** It reports none, so the answer carries none
   that the model did not measure.
3. **A Decision on Ollama asks the chat model.** It goes through `ChatEvaluateAdapter`,
   not through `/v1/systemone`.
4. **Only a decider with a text adapter makes a Value.** `valueDeciderNameSchema` names
   them. The chat model of Ollama can. TypeSafe and Ollaya cannot.
5. **An address without a key gets a placeholder key.** `openaiClient` passes `"none"` to
   the SDK.

## Consequences

- A Decision on a chat model costs one model call for each choice question.
- A page or a rule that reads probabilities gets none from a chat model.
- A Value node cannot pick TypeSafe or Ollaya.
- Points 1 and 3 can go when TanStack AI ships a bridge from a text adapter, or an
  evaluate adapter for Ollama.

## Where

- `packages/agents/src/decider-providers/chat-evaluate.ts`
- `packages/agents/src/decider-providers/decider-record.ts`
- `packages/agents/src/decider-providers/ollama.ts`
- `packages/agents/src/decider-providers/registry.ts`
