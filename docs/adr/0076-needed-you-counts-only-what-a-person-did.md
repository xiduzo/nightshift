# 76. Needed you counts only what a person did

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The dashboards measure how far each flow is out of the loop. "Needed you" says what a person
did to a run, read from its log. The log also holds what Night Shift did by itself. Planned
attention is no debt, and unplanned attention counts (dashboards research, Q12). The cost of
a run comes from its steps and its sessions.

## Decision

1. **Only what a person did counts.** That is a Gate or an Ask that a person answered, a
   resume, a stop and a take-over by a person.
2. **These do not count:** a deadline that chose for nobody, the daemon's own resumes and
   wakes, a signal, a stop that Night Shift made, and a move to another Device.
3. **An answer to a Gate or an Ask that the flow draws for a person is planned.**
4. **A session whose step is missing from the log still counts in the cost of the run.** The
   money was spent. `sumCost` adds each step's cost, then the cost of each session whose step
   is not in the log.

## Consequences

- A new event that Night Shift writes by itself must not count as "needed you". The count
  would rise without a person.
- A new way for a person to act on a run must count.
- A cost that sums steps only shows less than the run spent.

## Where

- `packages/engine/src/read/needed-you.ts`
- `packages/engine/src/read/run-views.ts`
