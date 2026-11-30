# 153. The open screens and the notifier hear of a change at once

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The notifier reads the run log and tells the screens. Two kinds of action change
nothing in the log of this computer at first:

- An action that travels to another Device as a command. The log changes only when
  that Device applies it.
- An action that waits on a Host for another Device: the answer of this computer, or
  one from the phone.

A person answers a Gate, and the Gate stays on the screen until the log follows.

At the start of the daemon, the engine already recovers runs and wakes timers. An event
that lands before the notifier listens is lost.

## Decision

1. **The open screens hear of a queued command when it is queued.** The daemon calls
   `runChanged` for the Space and the run when the commands change. An answered Gate
   leaves every screen at once.
2. **The same holds for an action that waits on a Host.** A change of the actions
   pending on Hosts calls `runChanged` too.
3. **The notifier listens at once.** The daemon starts it right after it is made,
   while the engine recovers runs.
4. **The daemon does not await the start of the notifier.** The start first reads the
   open Gates of every Space. It pushes the ones that opened while no notifier
   listened. The rest of the start does not wait for that read.

## Consequences

- A screen reads the run again before the log of this computer changed.
- A failure to tell the screens is logged and does not fail the action.
- Do not move the start of the notifier behind a slow step of the start. Events in
  that time are lost.
- A Gate that opened while the daemon was down still gets its push after the start.

## Where

- `packages/daemon/src/wire-notifications.ts`
- `packages/daemon/src/notifications/wire.ts`
