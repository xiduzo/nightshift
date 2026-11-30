# 73. A step that names knowledge folders gets a copy of them only

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A node of an Agent step can list folders of the project's knowledge, for example
`knowledge: ["books", "learnings/accepted"]`. An agent that sees a result steers toward it.
So a step that must not see the other folders must have no way to read them.

## Decision

1. **The step gets a view: a copy of the listed folders.** The copy is in a folder of its own,
   outside the knowledge folder and outside every worktree. No reconcile sees it. Nothing the
   agent writes there reaches the knowledge or the Space.
2. **Nothing is linked.** The files are copies, so a write to the copy never reaches the
   source. Each file keeps the time it last changed, which the index shows.
3. **The view has an `INDEX.md` of its own**, over those files only.
4. **`NS_KNOWLEDGE`, the line of the brief and the folder to read point at the copy.** The
   session never gets the path of the knowledge folder.
5. **Search and reads find nothing outside the folders** (`inFolders`).
6. **The view is made also when it is empty**, and it goes when the step ends.
7. **A view that cannot be made gives no knowledge, never the whole folder.** A failure must
   not give a restricted step more than its folders.
8. **The step's learnings still go to `learnings/proposed/` of the knowledge folder.**

## Consequences

- A step with `knowledgeOnly` can read less than expected when the view fails. It never reads
  more.
- A change that links files into the view, or puts the view inside the knowledge folder or a
  worktree, breaks points 1 and 2.
- A new tool that reads knowledge for a step must apply `inFolders`.

## Where

- `packages/engine/src/knowledge/files/application/open-knowledge-view.ts`
- `packages/engine/src/knowledge/steps/application/open-session-knowledge.ts`
- `packages/engine/src/knowledge/wire.ts`
