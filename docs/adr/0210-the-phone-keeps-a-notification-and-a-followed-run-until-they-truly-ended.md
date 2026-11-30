# 210. The phone keeps a notification and a followed run until they truly ended

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The phone shows things outside the app: the notification of a Gate, and a
run that it follows on the lock screen. The phone removes them when what
they show is over. Two cases look like an end and are none:

- A read of the open Gates can start before a push comes. That read does
  not know the Gate of the push yet.
- A run with the status `interrupted` counts as ended in most places. But
  Night Shift resumes an interrupted run by itself after a restart.

## Decision

1. **A shown notification counts as closed only when it is more than 30 s
   older than the read.** `staleGates` compares the time the notification
   showed with the time of the read of the open Gates (`READ_MARGIN_MS`).
   A newer notification stays, because the read may not know its Gate.
2. **An interrupted run does not count as ended on the lock screen.** The
   lock screen keeps following the run until it truly ends.

## Consequences

- A notification of a Gate that was answered within 30 s stays until the
  next read finds it old enough.
- The lock screen shows an interrupted run as still at work, until the run
  ends with another status.
- A change of the margin must keep it longer than a read of the open Gates
  can take.

## Where

- `packages/client/src/notifications/push.ts`
- `packages/client/src/widgets/progress.ts`
