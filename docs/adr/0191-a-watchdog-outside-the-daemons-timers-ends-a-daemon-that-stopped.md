# 191. A watchdog outside the daemon's timers ends a daemon that stopped

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Under a Bun bug, the timers of the daemon can stop while it still answers HTTP.
The lease heartbeat, the scheduler and the deadlines of the runs stop with them.
An HTTP check does not see this fault. A timer in the daemon cannot see it
either, because that timer stops too.

A Worker keeps its own timers. This was checked: they go on when the timers of
the main thread stop.

A computer that just woke from sleep also has an old heartbeat for a moment.

## Decision

1. **The desktop app starts a watchdog in a Worker.** The daemon tells the Worker
   of each lease heartbeat (`heartbeat`). Every 15 s the Worker checks the age of
   the last one. After two stale checks it kills the app. A heartbeat is stale
   after `HEALTH_STALE_AFTER_MS`.
2. **Opening the app again picks up the interrupted runs.** The watchdog only
   ends the app. It repairs nothing.
3. **`nightshift health --restart` checks twice before it stops Night Shift.**
   The two checks are 15 s apart. A computer that just woke from sleep gets one
   heartbeat to catch up. The command only stops a Night Shift that does not
   respond. Its service manager (launchd, systemd) starts it again.

## Consequences

- The watchdog must stay in a Worker. A check on the main thread stops with the
  timers it must watch.
- One stale check is never proof. Both paths wait for a second check.
- `health --restart` needs a service manager. Without one, Night Shift stays
  stopped.
- The watchdog can go when Bun no longer stops the timers.

## Where

- `apps/desktop/src/features/watchdog/watchdog.ts`
- `apps/desktop/src/features/watchdog/watchdog-worker.ts`
- `apps/server/src/features/cli/health.ts`
