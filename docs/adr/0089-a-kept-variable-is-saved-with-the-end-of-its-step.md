# 89. A kept variable is saved with the end of its step

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A kept variable (`keep: "project"`) holds its value between runs. There is one value for each
project, flow and variable name. The walk reads the values when a flow starts (`vars__init`).
Steps in parallel branches, or in two runs, can write the same variable at once. A daemon can
stop between two writes.

## Decision

1. **A write of a kept variable is saved in the batch of the `StepEnded` of its step.** A step
   never ends without its kept value, and a kept value is never saved without the end of its
   step.
2. **The last step to end wins.** Two steps that write at once each save their value.
3. **A resume reads the log, never the table.** The history of the values of a run stays in
   its events: `VariablesSet` and `StepEnded.variables`.
4. **Another Replica saves the values from the `StepEnded` that the exchange brings
   (`saveKeptWrites`).** A run it walks next, while its Host is away, starts from them too.
5. **A person can reset a kept variable.** The next run then starts from `initial` again.

## Consequences

- A save outside the batch of `StepEnded` can leave a step that ended without its value.
- A flow that needs each of two parallel writes cannot use one kept variable for both.
- The table can be built again from the events. The events cannot be built from the table.

## Where

- `packages/engine/src/variables/kept.ts`
