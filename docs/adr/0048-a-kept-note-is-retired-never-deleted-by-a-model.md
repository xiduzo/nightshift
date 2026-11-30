# 48. A kept note is retired, never deleted by a model

Status: accepted, 2026-11-29. Built, 2026-11-29 (engine and API). The pages come later.
Amended, 2026-11-30: Keep of the review kit no longer keeps a note that
replaces a kept note as a new note, and no longer drops a note that retires
one. It leaves both to wait in `learnings/proposed/`, for the Knowledge
page. So the consequence on the review kit no longer holds as written.

## Context

A person keeps a note, and each step of its scope gets it before it starts
(ADR 46, ADR 47). Until now nothing ever left. A note did not expire, and no
newer note took its place. A step gets at most 12 notes, so each note that
is wrong or old takes the place of a note that helps. A wrong note is worse
than no note: the agent follows it.

The Learner (ADR 37) reads a run that went wrong. It can see that an agent
had a note and the step still failed. But it could only propose a new note,
so a correction became a second note beside the wrong one.

A flow or a node that gets another name leaves its notes in the folder of
the old name (ADR 47). No step gets them, and nobody could see that.

Research on agent memory warns against a memory that a model edits by
itself: one wrong edit removes what a person decided, and nobody notices.

## Decision

1. **A person retires a note. Nothing deletes one.** A retired note leaves
   `learnings/accepted/` for `learnings/retired/`, at the same path below
   it. So the folder still says its scope, and a restore puts it back there.

   | Scope | Folder of a retired note |
   | --- | --- |
   | project | `learnings/retired/` |
   | flow | `learnings/retired/flows/<flow>/` |
   | node | `learnings/retired/flows/<flow>/nodes/<node>/.../` |

2. **The file says who retired it.** The note keeps the lines under it, and
   gets one more: "Retired by Ben on 2026-11-29." When a newer note took its
   place, one more line says so: "Replaced by a newer note." The lines do not
   start with `- `, as the line that says who kept a note does not.
3. **Nobody reads a retired note.** `learnings/retired/` is hidden from
   every reader, as `learnings/proposed/` is: the Knowledge page, the index,
   the search and `read_knowledge` leave it out. No step gets its notes: the
   store of the kept notes reads `learnings/accepted/` only. No source fills
   the folder, because `learnings/` is Night Shift's own.
4. **A person restores a note.** It goes back to the path it had, without
   the lines of its retire. The next step of its scope gets it again.
5. **A person moves a note to another scope.** The note goes to the file of
   the same name in the folder of the new scope, with who kept it. This
   serves a note whose flow or node got another name, and a scope that was
   wrong. The new scope must name a flow and a node that the project has.
6. **The Learner proposes a change, and a person decides.** An item of its answer is a
   new note, a note that replaces a kept note, or a retire of a kept note. A retire has
   one sentence that says why. It names the kept note by its id (ADR 46). At most five
   items in total. Its prompt allows a retire only when the evidence of this run
   contradicts the note. It asks for a replace before a new note that says nearly the
   same.
7. **The change is a line under the note that waits.** "Replaces the kept
   note `<id>`." or "Retires the kept note `<id>`." The line does not start
   with `- `, so every reader that knows only notes still reads the file.
   The `- ` line of a retire holds the reason. A note that replaces a kept
   note is proposed for the scope of that note.
8. **Keep applies the change.** Keep of a note that replaces one keeps the
   new note and retires the old one, with "Replaced by a newer note.", in
   one use case. Keep of a note that retires one retires it and keeps
   nothing. Delete changes nothing that is kept.
9. **A change to a note that is gone is dropped or refused.** The look back
   drops an item that names a kept note the project does not have. When the
   kept note goes while the proposal waits, Keep is refused, nothing
   changes, and the note still waits for a Delete.
10. **The Learner sees what the run's agents got.** The evidence lists the
    kept notes with their ids and scopes, and marks each note that a
    session of this run got (`KnowledgeNotesGiven`). The evidence stays
    within 24 000 characters.
11. **The event says where the step is.** `KnowledgeNotesGiven` also has
    `flow` and `node` for a session of a flow's run. So the log says which
    scopes a session was in. It is part of version 4 of the peer protocol,
    which no install runs yet.
12. **The apps get a list of the kept notes.** Each note has its id, text, scope, who
    kept or told it, the day and its file. It also has how many steps got it in the
    last 30 days and when last, and a doubt. A second list has the retired notes.
13. **Doubt is derived, never stored.** A kept note is doubted for one of
    three reasons, in this order:

    | Doubt | When |
    | --- | --- |
    | `stranded` | The project no longer has the flow or the node of its scope. |
    | `left-out` | Sessions in its scope got kept notes in the last 30 days, after the day it was kept, and none of them got this note. |
    | `unused` | It was kept more than 30 days ago, and no session in its scope got kept notes in the last 30 days. |

    Each read computes it from the flows and the log. Nothing retires a note
    for a doubt: it only shows to the person.
14. **The same role as Keep.** Retire, restore and move need a role that may
    start runs. Every Member reads the lists.

## Consequences

- A wrong note stops reaching agents as soon as a person retires it. The file still
  says what it was, who kept it and who retired it.
- A retired note syncs to every computer of the Space, as each file of the
  knowledge does. It takes space until someone removes the file by hand.
- The doubt reads the log of the computer that answers. A Device that did
  not walk a run has its events only after the Host sent them.
- A step with `knowledge: false`, or with a list of folders without
  `learnings/accepted`, logs no event. So the doubt counts only the sessions
  that could get a note.
- An event from before this decision has no `flow` and `node`. It counts
  for the notes of the project only.
- A file names the day a note was kept, not the hour. A session counts for
  the doubt from the next day on.
- The review kit runs where no TypeScript does, and it changes no kept
  note. Its Keep keeps a note that replaces one as a new note, and the old
  note stays. It keeps no note that retires one. A person retires the old
  note on the pages.
- A page from before this decision shows a retire as a note whose text is
  the reason. Its Keep retires the kept note.
- `keepLearning` and `deleteLearning` now name the person who decides, so a
  retire by a whole file's Keep says who did it.

## Not decided here

- The pages that list the kept and the retired notes, on the web and on the
  phone.
- Removing a retired note for good, and how long a retired note stays.
- Merging two kept notes that say the same.
- A retire by a rule, such as a note that no step got for a long time.
- Moving the notes by itself when a flow or a node gets another name.
