# 80. Search by meaning rests on measured numbers and never holds a search

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Search finds by words (an FTS5 table) and by meaning (vectors). Each embedding model has its
own scale of similarity. The vectors spike (`docs/research/knowledge-vectors.md`) measured
both ways on that repository's docs: words found 16 to 19 of 26 questions, and both fused
found 22 to 23. A Host's CPU takes 3 s for the vector of one query, and up to 8 s more while
a preparation runs. A person or an agent types the query, and FTS5 has a query syntax.

## Decision

1. **Only a measured model gets a floor.** Each model that Night Shift measured is one
   record, with its floor and its lines for close files and close notes. A model that is not
   there still works, but it gets no floor. A floor that nobody measured would hide right
   files.
2. **The thresholds of the evaluation are in one place** (`EVALUATION`). Search by meaning
   stays only when both fused beat words alone by at least 10 points of recall at 5. The
   measurement needs at least 20 marked questions. Below that, the numbers decide nothing.
3. **A search waits 15 s for the vector of its query** (`QUERY_TIMEOUT_MS`). Then it finds
   by words only.
4. **Close notes are "close", and nothing more.** A cosine cannot tell a note that repeats
   another from one that disagrees with it, since both are about one thing. The module never
   says which of the two it is, and it decides nothing.
5. **The read of the close notes never asks the model.** So no embed can hold a page. The
   vectors of the notes stay in the search index, by the hash of the note's text.
6. **Every typed word is quoted before it goes to FTS5.** No input is FTS5 syntax. A phrase
   stays a phrase. A word that ends in `*` matches as a prefix, and so does the last word.
7. **The marks of a match in an excerpt are the control characters `\u0002` and
   `\u0003`.** They are never in a text file, so no content reads as a mark.

## Consequences

- A new embedding model needs a trial before it gets a floor: one record and one floor run.
- A page that says "repeats" or "disagrees" for two close notes claims what the measure
  cannot know.
- A lower query timeout sends searches on a Host to words only while a preparation runs.
- A query built without the quoting lets a typed word change the search, or fail it.

## Where

- `packages/engine/src/knowledge/search/domain/embedding-model.ts`
- `packages/engine/src/knowledge/search/domain/evaluation.ts`
- `packages/engine/src/knowledge/search/application/search-knowledge.ts`
- `packages/engine/src/knowledge/search/domain/close-notes.ts`
- `packages/engine/src/knowledge/search/domain/ranking.ts`
