# 54. A folder of files is read at a low cost

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The knowledge of a project is a folder of files. Three parts ask what changed in it: the
reconcile with the document, `INDEX.md` and the search index. A step asks it often. A walk of
2 000 files, one file at a time, takes six times as long as all at once. A folder of PDFs can
ask for dozens of parses at once, and each parse holds memory. PDF.js may take away the buffer
that it gets.

## Decision

1. **"Changed" has one definition: the size or the time of a file differs.** The three parts
   ask one module. A caller that must be sure asks for the hash, which is read once for each
   snapshot. An edit that keeps both size and time is not seen. That is a choice: to read each
   file at each step costs more than it finds.
2. **A snapshot is true for the moment of its scan.** Nobody keeps one. A reconcile writes the
   folder, so a step scans again after it.
3. **Each caller keeps its own record to compare with.** `.reconciled.json` says what the
   folder last agreed with the document. It is the base of the merge: a path that it lacks is
   new and travels to every Device. The `files` table of `.search.sqlite` says what the index
   last read. That file is a cache that anyone may delete, and a new `SCHEMA_VERSION` deletes
   it. As the base of the merge, each rebuild would bring back files that another Device
   removed. Each record moves only when its own work is done, so a crash between a reconcile
   and a refresh recovers.
4. **The walk asks for the facts of all files at once.**
5. **One document is parsed at a time.** A read goes before all the work that waits in the
   background. So it waits for the one parse that runs, not for a batch.
6. **A PDF goes to PDF.js as a copy on its own buffer.**

## Consequences

- A tool that edits a file and keeps its size and its time hides the edit from the knowledge.
- The search index can be deleted at any time. Nothing else depends on it.
- A large folder of PDFs is learned slowly, one file at a time.
- The copy of decision 6 costs the size of the PDF in memory. It can go when PDF.js no longer
  takes the buffer.

## Where

- `packages/engine/src/folder-snapshot/folder-snapshot.ts`
- `packages/engine/src/file-loaders/file-loaders.ts`
