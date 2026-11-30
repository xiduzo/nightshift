# 50. The Learner reads the last runs of a flow

Status: accepted, 2026-11-29. Built, 2026-11-29. Amended, 2026-11-30: a
pattern asks the Learner once. `repeated-failure` is now held back by a note
for the failing node too, and both `repeated-failure` and `same-answer` are
held back when the pattern already held before the run. So decision 4 and
the two consequences on how often they ask no longer hold as written. See
"Learnings from runs that ended" in `docs/knowledge.md`.

## Context

The look back at a run that ended (ADR 37) read the run and the one run of
the same flow before it. So it saw a failure that came back once, and no
more. A step that failed 3 nights of 5 looked the same as one that failed
twice. And a Gate where a person gives the same answer each night gave no
signal at all, unless the person wrote a reason.

The dashboard already finds that pattern at a Gate for the next changes to try. The
pattern is at least 4 answers of a person in the last 30 runs of a flow. Of those
answers, 4 of 5 are the same.

## Decision

1. **The look back reads the last 5 runs of the flow.** They are the runs of
   the same flow that ended before the run, without test runs, among the
   last 50 runs of the project. The evidence lists them, one line each: when
   the run started, how it ended, where it failed, and what a person
   answered at a Gate. The lines take 2 400 characters at most, in the
   24 000 characters of the evidence.
2. **`repeated-failure`.** The run failed at a node where at least 3 of the
   last 5 runs failed: this run and the 4 before it.
3. **`same-answer`.** A person answered a Gate in this run. In the last 30 runs, a person
   also gave the same answer at that Gate at least 4 times. That answer came 4 of 5 times
   or more. Those are this run and the 29 before it. The dashboard and the look back ask
   one function (`sameAnswer` of `run-status`), with one window (`PATTERN_RUNS`). Only
   for a run in which a person answered a Gate does the look back read more than 5 runs.
4. **A Gate with a note asks nothing more.** `same-answer` is held back
   while the project has a note for the node of that Gate, kept or
   waiting. A retired note holds nothing back. The look back decides it
   with the notes it reads for the evidence, before it asks a model.
5. **No signal, no model.** The signals are pure functions over the runs. A
   run without one builds no evidence and asks no model, as before.
6. **A rule that can be checked, and never an answer for a person.** For `same-answer`,
   the prompt asks for one note for the node of the Gate. The note states the rule the
   person seems to apply, with the counts. It forbids a note that tells an agent to skip
   a Gate, to answer a Gate or to decide for a person. For `repeated-failure`, it asks
   for a note only when the evidence shows a cause. The answer still has at most 5 items.
7. **No step reads the runs before it.** Only the Learner does. A tool that
   lets a step read earlier runs stays open.

## Consequences

- A flaky step and a Gate that a person always answers the same way now
  give a proposed note, which a person keeps or deletes.
- Each run that ends reads up to 5 more runs, and up to 29 more when a
  person answered a Gate in it. The reads are local.
- `same-answer` asks the Learner once for each run while the pattern holds
  and the Gate has no note. When the Learner proposes none, or a person
  deletes the note, the next run with the pattern asks again.
- `repeated-failure` is not held back by a note: a note that did not stop
  the failure is what the Learner must see. It asks once for each run that
  fails at that node while 3 of the last 5 runs failed there. Most of those
  runs had the `same-failure` signal before, so few calls are new.
- The pattern at a Gate now shows in two places: as a next change to try on
  the dashboard, and as a proposed note. They rest on one rule.
- The evidence lists 5 runs, also when the `same-answer` signal counted 30.
  The signal's line has the counts.
