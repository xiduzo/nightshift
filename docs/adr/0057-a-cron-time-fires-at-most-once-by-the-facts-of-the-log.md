# 57. A cron time fires at most once, by the facts of the log

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The scheduler lives inside the engine. It looks on an interval, and once at start. Each look
reads the schedules of every project again, so an edit applies without a restart. A daemon can
stop between two looks, or between the start of a run and the fact that records it. A cron
time that was handled must never start a second run.

## Decision

1. **The rules derive from the event log.** The latest handled cron time of a schedule comes
   from its fired facts, its skipped facts and the trigger of a run's start (`ScheduleHistory`).
   A start that waits for a cleaner hour holds the schedule from `ScheduleHeld`, or from
   `StartHeld` with the schedule as its trigger, until its `HeldStartEnded`. The look does not
   ask the held starts.
2. **The start of a run with a schedule as its trigger is a schedule fact (`run-started`).** It
   closes the gap when the daemon dies between the start and its `fired` fact. `at` of a fact is
   the cron time, not the moment of the tick. The scheduler ticks later than the cron time.
3. **Only the latest due cron time counts.** It fires when it is at most `SCHEDULE_GRACE_MS`
   (15 minutes) late. A missed time fires up to the `lateMinutes` of its schedule (default 15).
   Later than that it is skipped, and the people of the Space hear of it.
4. **A start that fails is recorded with its error and not retried.**
5. **The order of a look is the rule.** The look reads the facts of the log first. A hold stops
   the look before it reads a project, and between two schedules. The Settings switch is read
   after the hold. One fact is logged for each handled time.
6. **The watch is in memory by design.** It keeps only what the log does not: when the scheduler
   began, since when it sees each schedule, and since when it is on. A restart begins a new watch.
7. **`wireSchedules` runs while the engine is made, not later.** The watch begins at that
   moment. A cron time before it counts as one that fell while the daemon was down.
8. **A save ends the "paused here" record last.** The schedules are saved first. A stop before
   the last step leaves the schedules paused, and they do not fire by surprise.

## Consequences

- A look that reads the switch or the schedules before the facts of the log can start a cron
  time twice.
- A caller that wires the schedules late moves the start of the watch.
- A failed start needs a person, or the next cron time.
- A change of the save order in decision 8 can make a schedule fire after a failed save.

## Where

- `packages/engine/src/schedules/domain/schedule-watch.ts`
- `packages/engine/src/schedules/domain/schedule-history.ts`
- `packages/engine/src/schedules/application/fire-due-schedules.ts`
- `packages/engine/src/schedules/adapters/out/flow-document-schedule-store.ts`
- `packages/engine/src/schedules/wire.ts`
- `packages/engine/src/log/events/space-payloads.ts`
