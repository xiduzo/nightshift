# 147. An error that nothing caught never stops the timers unseen

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Without a handler, Bun under `bun --hot` or `--watch` stops every `setTimeout` and
`setInterval` after one unhandled rejection or uncaught exception. HTTP keeps answering
(https://github.com/oven-sh/bun/pull/38206). The lease heartbeat, the scheduler and the
run deadlines all stop with the timers. With a handler, the timers go on. Under plain
`bun`, the process exits instead.

A daemon with dead timers looks alive from outside. So the guard comes first, and the
code around it must work, or fail in the open, when the timers are dead.

## Decision

1. **The daemon registers handlers for errors that nothing caught** (`guardProcess`).
   It registers them once per process and keeps them across reloads.
   - An unhandled rejection is logged, and the daemon keeps running.
   - An uncaught exception is logged. A daemon under a service manager
     (`nightshift serve`) then exits with code 1, and the service manager starts it
     again. In dev and in the desktop app it keeps running.
   - A daemon that cannot listen on its port does not get here. `startDaemon` stops it,
     and its caller says why and exits.
2. **The guard is the first thing a daemon start does.** An error that nothing caught
   must never stop the lease heartbeat or the scheduler, also not during the start.
3. **A stop is bounded by a timer, and needs no timer itself.** A clean stop may take
   2 seconds (`STOP_WITHIN_MS`) before the process exits anyway. The bound is a timer,
   and dead timers never fire it. The writes of a stop need no timer, so a stop still
   ends when they do.
4. **The watchdog pings of systemd come from `setInterval` on purpose.**
   `nightshift serve` sends `READY=1` once it serves, then `WATCHDOG=1` at half the
   watchdog time. When the timers of the daemon stop, the pings stop. systemd then
   kills the daemon and starts it again.
5. **Each systemd message spawns `systemd-notify`.** Bun has no Unix datagram socket. No
   maintained package does this for Bun without a native addon. The message then comes
   from a child process, so the unit sets `NotifyAccess=all`. `systemd-notify` runs
   without `--no-block`: it waits until systemd processed the message, so systemd can
   still tell the unit. Outside systemd (no `NOTIFY_SOCKET`) nothing happens.

## Consequences

- Do not move the watchdog pings off the timers of the daemon. A ping from another
  source hides dead timers.
- Do not add a step that waits on a timer to the stop. With dead timers, that stop
  never ends.
- `deploy/nightshift.service` must keep `NotifyAccess=all` while a child process sends
  the messages.
- The handlers can go when Bun keeps its timers after an unhandled error under `--hot`
  and `--watch`. The exit under a service manager stays useful without the bug.

## Where

- `packages/daemon/src/runtime/process-guard.ts`
- `packages/daemon/src/daemon.ts`
- `packages/daemon/src/runtime/signals.ts`
- `packages/daemon/src/runtime/systemd.ts`
- `deploy/nightshift.service`
