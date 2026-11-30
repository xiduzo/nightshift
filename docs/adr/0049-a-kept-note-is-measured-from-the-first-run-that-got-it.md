# 49. A kept note is measured from the first run that got it

Status: accepted, 2026-11-29. Built, 2026-11-29.

## Context

A kept note reaches each step of its scope before the step starts (ADR 46,
ADR 47). A person can retire it, and the Learner can propose that (ADR 48).
But nobody could see whether a note helped. The only facts about a note were
how many steps got it, and a doubt when none did. A retire rested on one run
that went wrong.

The dashboard already compares the runs of a flow before and after a change
of the flow. It compares the runs since the change against the 10 runs
before it. It gives a verdict only from 3 runs on each side (Q17 of
`docs/research/dashboards-2026-11.md`). A kept note is a change of the same
kind: from one moment on, the agents of a flow know one more thing.

## Decision

1. **A note starts to count in a flow at the first run that got it.** The
   moment is the start of the first run of that flow in which a step got the
   note (`KnowledgeNotesGiven`). The log gives it, with one read for a
   project. Nothing stores it. A run counts for its own flow, also when a
   step of a flow it called got the note. A quick run counts for no flow.
2. **The comparison is that of a change of the flow.** The flow's own ended
   runs from the moment on, against the 10 runs before it, with the same
   numbers. One function gives the runs of both comparisons (`runsAround`),
   and one function compares them (`compareRuns`). A test run and a run as a
   Subflow do not count.
3. **Counts, and no verdict under 3 runs.** Each side has its counts. With
   fewer than 3 runs on a side the verdict is `few`, as for a change.
4. **A change of the flow in the same time is said.** `flowChanged` is true
   when a person changed the flow between the first run compared and now.
   The comparison still shows. The person knows that the difference is not
   the note's alone.
5. **A note has at most 3 flows.** The flow with the most runs comes first.
6. **Nothing judges a note.** The Kept notes page shows the counts in one
   line for each flow, with no "better" or "worse". The timeline of a flow
   shows the first run that got a note as a mark of its own kind. A second
   table compares the runs. Nothing retires a note for its numbers.
7. **The Learner sees the comparison.** In its evidence, a kept note that
   the run's agents got has the counts for the flow of the run in one line.
   Its prompt takes them as more evidence for a replace or a retire, never
   as the only reason. It takes them as no evidence when the runs are too
   few or the flow changed too.
8. **The dashboard compares, and the knowledge gives the moments.** The
   knowledge reads the moments of the kept notes (`Knowledge.noteMoments`).
   The dashboard compares (`Dashboard.readNoteEffects`). The API and the
   daemon pass the moments on. So the dashboard imports no knowledge.

## Consequences

- On the Kept notes page, a person sees whether the runs of a flow went
  another way since a note. The counts are there to judge it.
- The comparison does not prove a cause. Other things change in the same
  time: the project, the model, a service that is down. The page shows a
  change of the flow, and no other change.
- When the first run that got a note was a test run, the moment is the
  start of that run. The runs compared start at the next run that counts.
- A note that moved to another scope keeps its id, and so its moment.
- A note with new words has a new id, and starts to count again.
- The log of the computer that answers gives the moments. A Device that did
  not walk a run has its events only after the Host sent them.
- Each read of the Kept notes page and of an opened flow row reads the
  events of the notes of the project. Nothing caches it.
