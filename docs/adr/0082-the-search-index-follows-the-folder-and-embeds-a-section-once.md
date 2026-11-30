# 82. The search index follows the folder and embeds a section once

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The search index holds the sections of a project's knowledge, with their words and their
vectors. Many writers change the folder: a sync kit, a person, the Space's knowledge as it
arrives. Embedding costs real time on a person's computer, at real Ollama time for each
section. LangChain's `index()` hashes a vector's text and metadata into its record. It
embeds a section again when that hash changes. LangChain.js has no
`MarkdownHeaderTextSplitter`.

## Decision

1. **The refresh has no hooks.** It looks at the folder. It reads again only the files whose
   size or time of change differ from the index's own files table, and it drops the files
   that went. A file whose content hash did not change is not split again. So the index stays
   right whoever changes the folder.
2. **Vectors are prepared only when someone looks at a project** (`prepareVectors`). There
   are no timers. The next look is also what tries a failed preparation again.
3. **Change detection has three layers, each for its own cost.** The files row of the index
   saves reading and splitting a file. The record hash in `index()` saves embedding a
   section. The state of the project saves asking `index()` when nothing changed.
4. **Sections have 1 200 characters with 150 of overlap.** The vectors spike found that
   fewer, larger sections index two times faster and find more than sections of 600. The
   splitter is LangChain's `RecursiveCharacterTextSplitter`, and markdown is cut at its
   headings first. Night Shift's own code finds the headings of a section, from the line
   where the section starts (`placedSection`).
5. **The model reads the file's title, the headings above the section, then the section.** A
   heading that the text already says does not come twice. Measured on this repository's
   docs, the repeat found the same files, at lower ranks.
6. **The id of a section is a hash of its path and of what the model reads.** It holds
   nothing about where the section stands. An id that changes when a section moves (a row
   id, a position) would embed every section of a file at each edit.
7. **The metadata of a record holds only what does not move when a section moves**: the path
   and the section id. `index()` hashes the metadata.
8. **Every section goes to `index()`, with `cleanup: "full"`.** `index()` does not see a
   removed file. Only the full cleanup removes what it did not see.
9. **The vectors are read for the model before the state is read or cleared.** Another model
   makes every project behind. The preparation reads the vectors before it clears
   `behind`. The status read does the same before it reads the state.

## Consequences

- No writer needs to tell the index about a change. A writer that keeps size and time of
  change the same for new content is not seen.
- A project that nobody looks at has no vectors. Search finds by words there.
- A position, a row id or a line number in the section id or the metadata makes each edit
  embed the whole file again.
- A preparation that sends only changed sections with `cleanup: "full"` would remove the
  vectors of every other section.
- A change of the section size needs a new measurement, and it embeds everything again.
- The heading code can go when LangChain.js gets a markdown header splitter.

## Where

- `packages/engine/src/knowledge/search/application/refresh-search-index.ts`
- `packages/engine/src/knowledge/search/domain/vector-states.ts`
- `packages/engine/src/knowledge/search/adapters/out/langchain-section-splitter.ts`
- `packages/engine/src/knowledge/search/domain/sections.ts`
- `packages/engine/src/knowledge/search/adapters/out/langchain-vector-indexing.ts`
- `packages/engine/src/knowledge/search/application/prepare-vectors.ts`
- `packages/engine/src/knowledge/search/application/read-meaning-status.ts`
