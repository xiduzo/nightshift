# 46. A kept note reaches the agent before it starts

Status: accepted, 2026-11-29. Built, 2026-11-29.

## Context

A person keeps or tells a learning: a short note about the project, in
`learnings/accepted/`. Until now, an Agent step got one line that names the knowledge
folder and its `INDEX.md`. So a kept note reached the next agent only when that agent
searched for it, or read the right file. An agent that is busy with its task seldom does.
The person who kept the note could not tell whether an agent ever saw it.

Research on agent memory says three things. A rule works when it arrives before the work
starts. It works in a small set with a limit, because a long list dilutes each rule. And
each use must leave a trace, or nobody can measure what a note changed.

## Decision

1. **The kept notes are in the session brief.** An Agent step that gets the knowledge also
   gets the text of the kept notes, after the line that names the folder: "People kept
   these notes about this project. Follow them:" and one `- ` line for each note. The
   brief has no line that says who kept a note, and no file header.
2. **A small set with a limit.** At most 12 notes and at most 2 000 characters of note
   text for each step (`MAX_STEP_NOTES`, `MAX_STEP_NOTE_CHARS`). The other notes stay in
   the folder, where a search finds them.
3. **The newest notes win.** A note is as new as the day in the line under it ("Kept by
   Ada on 2026-11-16."). A note with no such line is as new as the last change of its
   file. Two notes of the same age: the later file first, then the later line of a file.
   A note that does not fit is left out, and an older, shorter note can still fit.
4. **One parser.** `parseDatedLearnings` of `@nightshift/flows` reads the notes and their
   days, beside `formatPersonNote`, which writes that line. `parseLearnings` is that
   parser without the days. The format of the files does not change.
5. **Read after the reconcile, from the folder.** The computer that runs the step picks
   the notes after the reconcile before the step, from the files that the step may read
   (`openSessionKnowledge` and `stepNotes` of `knowledge/steps`). It reads at most the
   500 newest files of `learnings/accepted/`, and at most 1 MB of each.
6. **The view decides.** A step with `knowledge: false` gets no note. A step with a list
   of folders gets the notes only of the files in its view, so a list without
   `learnings/accepted` gives none. A project with no kept note gets no extra text.
7. **Every harness gets them the same way.** The notes are part of the instructions of the
   brief, so they arrive where the one line arrives. That is in the system prompt of
   Claude Code, and before the prompt of every other harness.
8. **Each use leaves a trace.** The session logs one event on its step,
   `KnowledgeNotesGiven`, with the id of each note it got and how many notes the limits
   left out. It is one more event of the family of `KnowledgeSearched` and
   `KnowledgeRead`: the same log, on the same step and session. An id is the first 16
   hex characters of the SHA-256 of the note's words, in lower case with single spaces.
   So the same note has one id in every run, and the same words in two files are one
   note. A session that got no note, and left none out, logs nothing.
9. **A failure leaves the notes out.** When the notes cannot be read, the step starts
   without them and the computer logs a warning.

## Consequences

- A note that a person keeps reaches the next Agent step of the project, on any computer
  of the Space, with no search.
- Each Agent step with kept notes gets at most 2 000 more characters of instructions.
- A project with more than 12 kept notes gives its older notes only through a search.
  The event says how many were left out.
- The events can answer "which runs came before and after a note" and "which notes did
  no step get in 30 days". No page reads them yet.
- A change of a note's words gives it a new id. The count of the old id stops there.
- A note without a day is as new as its file. A sync that writes the file again makes
  its notes look new.
- `PROTOCOL_VERSION` is 4 (ADR 45). The shape of the peer protocol did not change, but its
  meaning did. A session item of a Device for a Host's run can now say which notes the
  session got. The exchange carries `KnowledgeNotesGiven`. A Host of version 3 would log
  that item as a read with no path. So a peer of version 3 waits for an update, and the
  description of the event payload names the change for the version test.

## Not decided here

- Which notes to give when a project has many: by the step's task, by how often a note
  helped, or by a person's choice.
- A page that shows which notes a step got, and which notes no step got.
- Whether a note that nobody got for a long time should go.
- Notes for a Command step, and for the assistants outside a run.
