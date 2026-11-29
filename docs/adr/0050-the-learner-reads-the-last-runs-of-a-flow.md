# 50. The Learner reads the last runs of a flow

Status: accepted, 2026-11-29. Built, 2026-11-29.

## Context

The look back at a run that ended (ADR 37) read the run and the one run of
the same flow before it. So it saw a failure that came back once, and no
more. A step that failed 3 nights of 5 looked the same as one that failed
twice. And a Gate where a person gives the same answer each night gave no
signal at all, unless the person wrote a reason.

The dashboard already finds that pattern at a Gate for the next changes to
try: at least 4 answers of a person, and 4 of 5 of them the same, in the
last 30 runs of a flow.

## Decision

1. **The look back reads the last 5 runs of the flow.** They are the runs of
   the same flow that ended before the run, without test runs, among the
   last 50 runs of the project. The evidence lists them, one line each: when
   the run started, how it ended, where it failed, and what a person
   answered at a Gate. The lines take 2 400 characters at most, in the
   24 000 characters of the evidence.
2. **`repeated-failure`.** The run failed at a node where at least 3 of the
   last 5 runs failed: this run and the 4 before it.
3. **`same-answer`.** A person answered a Gate in this run, and a person
   gave the same answer at that Gate at least 4 times, and 4 of 5 times or
   more, in the last 30 runs: this run and the 29 before it. The dashboard
   and the look back ask one function (`sameAnswer` of `run-status`), with
   one window (`PATTERN_RUNS`). Only for a run in which a person answered a Gate does the
   look back read more than 5 runs.
4. **No signal, no model.** The signals are pure functions over the runs. A
   run without one builds no evidence and asks no model, as before.
5. **A rule that can be checked, and never an answer for a person.** For
   `same-answer`, the prompt asks for one note for the node of the Gate
   that states the rule the person seems to apply, with the counts. It
   forbids a note that tells an agent to skip a Gate, to answer a Gate or
   to decide for a person. For `repeated-failure`, it asks for a note only
   when the evidence shows a cause. The answer still has at most 5 items.
6. **No step reads the runs before it.** Only the Learner does. A tool that
   lets a step read earlier runs stays open.

## Consequences

- A flaky step and a Gate that a person always answers the same way now
  give a proposed note, which a person keeps or deletes.
- Each run that ends reads up to 5 more runs, and up to 29 more when a
  person answered a Gate in it. The reads are local.
- `same-answer` holds for each later run while the pattern holds. So each
  of those runs asks the Learner once. The evidence lists the notes that
  are kept and that wait, and the prompt says to leave out what they say.
- The pattern at a Gate now shows in two places: as a next change to try on
  the dashboard, and as a proposed note. They rest on one rule.
- The evidence lists 5 runs, also when the `same-answer` signal counted 30.
  The signal's line has the counts.
