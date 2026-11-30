# 52. A flow is measured against its own runs

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The dashboard shows what the runs of a Space cost, how steady each flow is, and how much a flow
still needs a person. Flows differ a lot, so one number does not fit all of them. Some runs
bend a measure: a test run, a run that failed early, a run that asked no agent, a run with a
step of unknown cost, and a run as a Subflow.

## Decision

1. **Nobody sets a threshold.** All of it is read from the runs. The usual run of a flow is the
   median of its own finished runs. The usual range of the watch is what the runs before did. A
   signal is one way in which the flow left that range.
2. **A run counts under its own flow, and a Subflow counts in the run that called it.** So the
   flows add up to the total.
3. **A test run counts in the spend only.** It does not count in a usual run, in a way to save,
   or in the watch.
4. **The cost of the agents of Night Shift for their answers is its own line (help).** It is in
   no run, so it is in no total of the runs.
5. **A finished run with a step of unknown cost is left out of the cost spread and counted in
   `unknown`.** It would look cheaper than it was.
6. **A finished run that asked no agent or model is left out too, and counted in `free`.** Such
   a run, for example one that found nothing to do, cost nothing for sure. It would drag the
   cost down.
7. **A run that did not finish stays out of what a run costs.** A run that failed early spent
   next to nothing. Its spend shows on its own.
8. **The last day is the latest day with a real run, with its test runs among them.** A day of
   only test runs was a try, not a day of work, so the day before it shows. Without any real
   run, the latest day with runs shows.

## Consequences

- A new flow has no usual run and no range until it has finished runs.
- The cost of a Subflow does not show under the flow of the Subflow.
- The counts `unknown` and `free` must show beside the cost spread, or runs seem to be missing.
- A person who wants a fixed budget for a flow does not get one from these measures.

## Where

- `packages/engine/src/dashboard/measures/domain/spend.ts`
- `packages/engine/src/dashboard/measures/domain/watch.ts`
- `packages/engine/src/dashboard/measures/domain/flow-health.ts`
- `packages/engine/src/dashboard/measures/domain/summary.ts`
