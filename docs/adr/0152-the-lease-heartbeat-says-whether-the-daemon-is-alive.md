# 152. The lease heartbeat says whether the daemon is alive

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

One daemon holds the lease of a database. It writes a heartbeat on the lease row every
10 seconds, from a timer. This lease of the daemon is not the Lease node of ADR 7.

HTTP can still answer while the daemon hangs or its timers stopped. So an HTTP answer
alone does not prove that the daemon works.

The daemon reads its database through libsql. `bun:sqlite` is a second copy of SQLite.
In one process the two copies do not see the locks of each other. When the `bun:sqlite`
connection closes, it can reset the shared-memory file under the daemon. The daemon then
dies with a SIGBUS.

## Decision

1. **Health comes from the age of the lease heartbeat.** A heartbeat older than three
   periods (30 seconds, `HEALTH_STALE_AFTER_MS`) means the daemon hangs or its timers
   stopped. `GET /health`, `nightshift health` and the watchdogs all read this.
2. **A health read uses no timer.** It needs `now()` and the database only. So it
   answers truthfully when the timers of the daemon are dead.
3. **Only another process reads the heartbeat from the file with `bun:sqlite`**
   (`readHeartbeatFile`, for `nightshift health`). The daemon process never opens its
   own database with `bun:sqlite`. The desktop watchdog hears the heartbeat from the
   daemon instead (`Daemon.onLeaseHeartbeat`).
4. **A heartbeat renews the lease whatever the age of the last one.** A daemon whose
   computer slept keeps the lease as long as no other daemon took it. The update checks
   only that the row is still the lease of this daemon.

## Consequences

- A health check that only calls an HTTP route and reads no heartbeat age is not a
  health check.
- Code that runs in the daemon process must not import `readHeartbeatFile`, or any other
  `bun:sqlite` reader of the daemon's database.
- A computer that wakes after a long sleep goes on as before. A daemon that lost the
  lease while it slept learns so on its next heartbeat.
- Decision 3 can go when the daemon and its readers use one copy of SQLite.

## Where

- `packages/daemon/src/runtime/lease/health.ts`
- `packages/daemon/src/runtime/lease/heartbeat.ts`
- `packages/daemon/src/runtime/lease/lease.ts`
