# 104. A schedule keeps the time zone of the person who saved it

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The Host fires every schedule (ADR 15). The clock of the Host is not always the clock of
the person. A `cron` line and a `stopAt` time mean an hour on some clock.

Night Shift reads cron lines with croner. Croner starts a timer when it gets a callback.

## Decision

1. **A schedule has a `timeZone`.** It is the time zone of the person who saved the
   schedule, and the clock of `cron` and `stopAt`. Night Shift writes it on a save. The
   Host then fires the schedule at the same hour, whatever its own clock says. Unset: the
   clock of the computer that fires it.
2. **Croner gets no callback.** `cronOf` makes a `Cron` in `5-part` mode with the time
   zone and nothing more. Croner computes times and never starts a timer.

## Consequences

- A save from another time zone changes the hour at which the schedule fires.
- A schedule without `timeZone` fires on the clock of the computer that fires it.
- A callback in `cronOf` starts a timer in a package that only computes times.

## Where

- `packages/flows/src/schedules/schedules.ts`
