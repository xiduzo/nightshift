# 85. One daemon holds the lease of a database, and its heartbeat says whether it is alive

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Two daemons that write one database corrupt it. So one daemon holds the lease of a database.
The lease is one row. The daemon writes a heartbeat on that row every 10 seconds
(`LEASE_HEARTBEAT_MS`), from a timer. This lease of the daemon is not the Lease node of ADR 7.

Under a Bun bug, the timers of the daemon can stop while it still answers HTTP. The lease
heartbeat, the scheduler and the deadlines of the runs stop with them. A daemon can also hang.
So an HTTP answer alone does not prove that the daemon works. A timer in the daemon cannot see
the fault, because that timer stops too.

A Worker keeps its own timers. This was checked: they go on when the timers of the main thread
stop. A computer that just woke from sleep also has an old heartbeat for a moment.

The daemon reads its database through libsql. `bun:sqlite` is a second copy of SQLite. In one
process the two copies do not see the locks of each other. When the `bun:sqlite` connection
closes, it can reset the shared-memory file under the daemon. The daemon then dies with a
SIGBUS.

## Decision

The lease:

1. **One daemon per database.** The daemon takes the lease before the engine recovers
   interrupted work and before the scheduler starts. A second daemon on the same database
   refuses to start and exits with code 1.
2. **A holder that stops its heartbeat loses the lease after the stale window**
   (`LEASE_STALE_AFTER_MS`, 90 seconds). It died, or its computer slept. The next daemon that
   starts takes the lease.
3. **The `epoch` grows by one on every acquisition.** The next heartbeat of the old holder
   matches no row. That is how it learns that it lost the lease. A null `owner` means released.
4. **A daemon that lost the lease fences itself.** It exits with code 3 and writes nothing
   more. Its heartbeat stops when the lease is released.
5. **A heartbeat renews the lease whatever the age of the last one.** A daemon whose computer
   slept keeps the lease as long as no other daemon took it. The update checks only that the
   row is still the lease of this daemon.
6. **A daemon that cannot listen holds nothing.** It stops its engine, its timers and its lease
   before it throws. Else the next start finds the lease held.

Health:

7. **Health comes from the age of the lease heartbeat.** A heartbeat older than three periods
   (30 seconds, `HEALTH_STALE_AFTER_MS`) means the daemon hangs or its timers stopped.
   `GET /health`, `nightshift health` and the watchdogs all read this.
8. **A health read uses no timer.** It needs `now()` and the database only. It answers
   truthfully when the timers of the daemon are dead.
9. **Only another process reads the heartbeat from the file with `bun:sqlite`**
   (`readHeartbeatFile`, for `nightshift health`). The daemon process never opens its own
   database with `bun:sqlite`. The desktop watchdog hears each heartbeat that the database took
   from the daemon instead (`onHeartbeat`, `Daemon.onLeaseHeartbeat`).

The watchdogs:

10. **The check runs outside the timers it watches.** In the desktop app it is a Worker. For
    `bun run night` it is the process of the script. For a service it is the command
    `nightshift health --restart`, or the watchdog of systemd.
11. **One failed check is never proof.** Every path acts only after two failed checks in a row,
    15 s apart. A computer that just woke from sleep gets one heartbeat to catch up.
12. **The watchdog only ends the daemon. It repairs nothing.** The next start picks up the
    interrupted runs.
13. **The desktop Worker reads the lease heartbeat.** The daemon tells the Worker of each
    heartbeat (`heartbeat`). After two stale checks the Worker kills the app.
14. **The watchdog pings of systemd come from `setInterval` on purpose.** `nightshift serve`
    sends `READY=1` once it serves, then `WATCHDOG=1` at half the watchdog time. When the
    timers of the daemon stop, the pings stop. systemd then kills the daemon and starts it
    again.
15. **`nightshift health --restart` stops only a Night Shift that does not respond.** It stops
    only the process that took the lease, on this computer. A pid that the system gave to
    another process since is left alone. The process must have started no later than 2 seconds
    after the lease was taken. The stop sends SIGTERM, waits 5 seconds, then sends SIGKILL. The
    service manager (launchd, systemd) starts Night Shift again.
16. **The night script asks `/health`, with 5 s for an answer.** It starts 60 s after the server
    starts, because a new server sets up its database first. After two failed checks it stops
    the server with SIGTERM, and with SIGKILL 5 s later. Then it starts the server again, and
    the server picks up its runs.

## Consequences

- A health check that only calls an HTTP route and reads no heartbeat age is not a health
  check. `/health` must answer 503 when the timers of the server stop. The night script reads
  nothing else.
- A check on the main thread of the daemon stops with the timers it must watch.
- Code that runs in the daemon process does not import `readHeartbeatFile`, or any other
  `bun:sqlite` reader of the daemon's database.
- The lease must never be taken without a new epoch. Without it, two daemons can each think
  that they hold the lease.
- A computer that wakes after a long sleep goes on as before. A daemon that lost the lease
  while it slept learns so on its next heartbeat.
- Do not move the watchdog pings off the timers of the daemon. A ping from another source hides
  dead timers.
- `health --restart` needs a service manager. Without one, Night Shift stays stopped.
- Decision 9 can go when the daemon and its readers use one copy of SQLite.
- The desktop Worker can go when Bun no longer stops the timers. The night script keeps its
  watchdog, because a server can still hang.

## Where

- `packages/daemon/src/runtime/lease/lease.ts`
- `packages/daemon/src/runtime/lease/hold-lease.ts`
- `packages/daemon/src/runtime/lease/health.ts`
- `packages/daemon/src/runtime/lease/heartbeat.ts`
- `packages/daemon/src/runtime/systemd.ts`
- `packages/daemon/src/start.ts`
- `packages/db/src/schema/daemon.ts`
- `apps/desktop/src/features/watchdog/watchdog.ts`
- `apps/desktop/src/features/watchdog/watchdog-worker.ts`
- `apps/server/src/features/cli/health.ts`
- `scripts/night.ts`
