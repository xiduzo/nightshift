# 77. Night Shift paces what it sends to Ollama

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Ollama makes the vectors for search by meaning. Ollama answers one request at a time. On a
Host's CPU, one section takes about 4 s with `qwen3-embedding:0.6b`. LangChain's `index()`
hands over batches of 32 sections. Such a batch holds Ollama for minutes, and a query that
waits behind it times out.

With Ollama's default context of 32K tokens, the embedding model takes 4.8 GB of memory.

## Decision

1. **The embedding model runs with a context of 2 048 tokens** (`NUM_CTX`). The model then
   takes about 1 GB. A section of 1 200 characters is far below 2 048 tokens.
2. **A preparation sends its sections in requests of about 1.5 s each** (`PACE_MS`).
   `PacedEmbeddings` learns how many sections that is, up to the 32 of one batch.
3. **A query goes first.** The preparation sends its next request only once the queries have
   their answer.
4. **The pacing is a LangChain `Embeddings`.** `index()` and the vector store take it as
   they take any other.
5. **The vectors of the notes of all projects are made in one queue**, for the same reason:
   Ollama answers one request at a time.

## Consequences

- A preparation takes longer in total, and a search during it gets its vector in time.
- A second path that sends sections to Ollama without the pacing makes queries time out.
- A larger section size must stay below the 2 048 tokens, or `NUM_CTX` must grow with it.
- The pacing and the one queue can go when Ollama answers requests side by side.

## Where

- `packages/engine/src/ollama/embedder.ts`
- `packages/engine/src/knowledge/search/domain/close-notes.ts`
