# 110. The check of a flow follows the engine and costs linear time

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The check of a flow must say what the engine does. Its cost must grow in step with the
size of the flow, and scale tests hold it to that.

Two facts:

- When more than one edge leaves a node on the same outcome, the engine picks the first
  edge without a `max`.
- A chain of nodes is one component for each node in the search for cycles.

A test of cost that measures wall time fails on a busy machine.

## Decision

1. **An edge after an edge without a `max` is never taken, and the check says so.** The
   check gives a warning for a later edge on the same node and outcome. Two or more edges
   without a `max` are a fan-out, which `checkBranches` checks.
2. **The search for cycles reads the order of the nodes from a map.** It builds the map
   once. A scan of the node list to place each component would read the list once for each
   node.
3. **The scale tests measure the time the thread worked.** `workedMs` reads
   `process.threadCpuUsage()`. The time that the machine gives to other work does not
   count, so a busy machine does not change the result.
4. **The cost of a call is the lowest of five rounds.** The rounds of the small flow and
   the large flow run in turns. A disturbance only adds to a measurement, so the lowest
   one is the nearest to the cost.

## Consequences

- The warning of item 1 rests on a rule of the engine. A change to how the engine picks an
  edge must change the check in the same change.
- A scan in a loop over the components makes the check quadratic on a chain. The scale
  tests of `flow.perf.test.ts` fail then.
- A change to wall time or to an average makes the scale tests fail by chance.

## Where

- `packages/flows/src/validate/flow.ts`
- `packages/flows/src/validate/cycles.ts`
- `packages/flows/src/validate/flow.perf.test.ts`
