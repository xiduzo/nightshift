# 95. An engine test allows for the shared process and the two clocks

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

`bun test` runs the test files of a package in one process, and keeps one module for every
file. So a spy on a module also sees what earlier files left at work. An engine that a test
leaves alive goes on with its timers.

The database stamps the time of each event (`unixepoch()`). The `now` of the engine reads the
clock of the process. On one computer they are one clock. A test that moves the clock of the
process moves only the clock of the engine.

## Decision

1. **A test that counts calls counts only those of its own run.** The sharing test of the run
   views gives its run a fixed id and counts only the derivations of that run.
2. **The cleanup of a sandbox ends every engine a test made over its database.** `lifetimeOf`
   keeps one lifetime for each database, and `createTestEngine` uses it. An engine left alive
   sweeps its gone folder a minute later, in the middle of another file.
3. **A test that compares the time of an event with the `now` of its engine adds
   `databaseClockAhead`.** That function measures how far the clock of the database is ahead
   of the clock of the process, in ms. The error is half the time the query takes.

## Consequences

- A count over all runs in a test can fail only when the test runs after another file.
- A test that makes an engine outside `createTestEngine` must end it itself.
- A test with a moved clock that leaves out the offset compares two different clocks.
- Decision 1 can go when `bun test` gives each file its own modules.

## Where

- `packages/engine/src/runs/views/adapters/out/drizzle-run-views-sharing.test.ts`
- `packages/engine/src/testing/test-support.ts`
