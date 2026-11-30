# 141. The computer nearest the work answers first

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A call of a person can pass through more than one computer: this computer,
its Host, and sometimes another Device behind that Host. Each one has a
deadline. The computer nearest the work knows best why the call failed. If
an outer computer gives up first, the person reads "did not answer in time"
in place of the real refusal.

A deadline is a race between the call and a timer. When the timer aborts the
call, the call rejects too, with its own error.

## Decision

1. **An outer deadline is longer than the inner one.**
   - A run start on a Host: this computer waits `START_DEADLINE_MS` plus
     30 s. `START_DEADLINE_MS` (4 minutes) is the Host's own limit on a
     start, so the Host's refusal comes first.
   - A move of a secret on another Device: the Home Host waits
     `MOVE_DEADLINE_MS` for the Device, which is `PERSONAL_DEADLINE_MS`
     (20 s) plus 25 s. The Device's own save at its Host may take
     `PERSONAL_DEADLINE_MS`.
   - The Device that asks for the move waits 10 s longer than the Home Host.
     The Host waits for the Device first.
2. **The deadline's error comes before the abort.** `hostCall` rejects with
   the deadline's error, and only then aborts the call. The aborted call
   rejects too, but too late to win the race.
3. **A stream that opened in time runs on.** The abort signal fires only
   when the deadline passes before the call answers.

## Consequences

- A change of `START_DEADLINE_MS` or `PERSONAL_DEADLINE_MS` keeps the order,
  because the outer deadlines are sums.
- A new call that passes through a Host must add to the inner deadline. It
  must not set a number of its own.
- If the abort comes before the reject in `hostCall`, the person reads the
  words of an aborted call in place of "too slow".

## Where

- `packages/devices/src/links/from-host.ts`
- `packages/devices/src/relay/relay.ts`
- `packages/devices/src/secrets/moves/application/move-on-device.ts`
- `packages/devices/src/secrets/moves/wire.ts`
