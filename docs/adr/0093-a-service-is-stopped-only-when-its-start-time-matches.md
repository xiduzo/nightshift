# 93. A service is stopped only when its start time matches

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A service lives for its scope (ADR 9). Night Shift records the process id of a service and
ends its process group later, on its Device, with a shell script. After a reboot that id may
be the id of another process. The script runs under `sh`. On Debian and Ubuntu `sh` is dash.

## Decision

1. **The script ends the group only when the start time matches.** It compares the output of
   `ps -o lstart=` for `NS_SERVICE_PID` with `NS_SERVICE_STARTED`. When they differ, it does
   nothing.
2. **With no start time known, it does nothing.**
3. **It sends SIGTERM, then SIGKILL.** It waits up to 20 times 0.25 seconds for the group to
   end before the SIGKILL.
4. **The script puts no `--` before the group.** dash refuses it.

## Consequences

- A service whose start time was never recorded is not stopped by this script.
- A `--` added to the `kill` command breaks the stop on a Host that runs Debian or Ubuntu.
- A stop without the check on the start time can kill a process that is not of Night Shift.

## Where

- `packages/engine/src/services/keeper.ts`
