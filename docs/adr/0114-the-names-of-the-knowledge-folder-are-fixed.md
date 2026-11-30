# 114. The names of the knowledge folder are fixed

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Night Shift keeps files of its own in the knowledge folder of a project: the proposed, the
accepted and the retired learnings, and the question set. The kits, the engine and the web
app all name these files.

The names are in three places that a code change does not reach: on the disk of every
Device, in the knowledge document of the Space, and in the shell of each kit that a
project copied. A copy of a kit in a project holds its shell as written.

The text of a learning file is on the disk of every Device too, and in the accepted
learnings that agents read.

## Decision

1. **One module names what Night Shift keeps in the folder.** It is
   `packages/flows/src/kits/knowledge/layout/layout.ts`. It imports nothing, so every
   layer can use it. The kits generate their shell from it.
2. **The names do not change.** A new name breaks what is already there. `layout.test.ts`
   pins the names. A test in `kits.test.ts` pins the shell that the copies in projects
   already hold, for the kits `files`, `folder`, `web`, `jira` and `confluence`.
3. **"Night Shift's own" answers two questions, and the answers differ on purpose.**
   `isKnowledgeOwnFolder` says whether a source may fill a folder or a person may remove
   it. `isHiddenFromReaders` says whether a person or an agent reads it.

   | Folder | A source fills it or a person removes it | A person or an agent reads it |
   | --- | --- | --- |
   | `learnings/proposed` | no | no |
   | `learnings/accepted` | no | yes |
   | `learnings/retired` | no | no |
   | `evals` | no | no |
   | any other | yes | yes |

   `learnings/accepted` is the one folder where the answers part. A source must not
   overwrite what a person kept, and agents read it.
4. **The notes one person told go in one file for that person.** The file is
   `told-<person>.md` in `learnings/accepted/`. Two people who tell at once on two Devices
   never write the same file.
5. **The format of a learning file is in `flows`.** Every layer that holds notes must
   agree on it: the report of an agent (`agents`), the file (`engine`), the transcript
   (`apps/web`) and the shell of the review kit. The file is the header of Night Shift,
   then one note for each `- ` line.
6. **The words of a learning file stay readable.** Old files keep the words. A change of
   the format must still read those files.

## Consequences

- A change that fails one of the pin tests leaves the copies of kits in projects behind.
  Change the plan, not the test.
- One function for both questions would hide the kept learnings from agents, or let a
  source overwrite them.
- One file for all told notes would let two Devices write the same file at once.

## Where

- `packages/flows/src/kits/knowledge/layout/layout.ts`
- `packages/flows/src/kits/knowledge/layout/layout.test.ts`
- `packages/flows/src/kits/knowledge/learning-file/learning-file.ts`
- `packages/flows/src/kits/kits.test.ts`
