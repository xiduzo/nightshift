# 66. The order of two writes follows the crash between them

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Many actions of the engine write in two places: the log and the transcript, a file and the bus,
the log and a process, the checkpoints and the log. The daemon can die between the two writes,
and a reader can come between them. The order decides what the reader or the next daemon finds.

## Decision

1. **A transcript entry goes to disk first, then on the bus.** `watchRun` depends on this order.
2. **`GateOpened` goes in the log before the transcript line.** The Gate is open, also when the
   daemon dies before the transcript line is written.
3. **`ServiceStarted` goes in the log as soon as the process runs, before the probe.** The
   engine then stops the service, whatever happens next. A resume does not assume that the old
   process lives.
4. **The files of an answer to a Gate are saved before the Turn takes the answer.** The session
   that the answer starts has them. An answer that the Turn refuses leaves the files as
   artifacts of the run.
5. **The prune of the thread comes before the end of the run is logged.** Once the log says
   that the run ended, a person may resume it. The slot frees right after the end.

## Consequences

- A change of one of these orders needs a new answer to "what if the daemon dies here".
- A Gate can be open with no transcript line. A reader of the transcript must accept that.
- A service can be in the log and not be ready. The engine stops it all the same.
- A refused answer can leave files with the run that no step reads.

## Where

- `packages/engine/src/graph/recorders/recorders.ts`
- `packages/engine/src/graph/step/gate.ts`
- `packages/engine/src/graph/nodes/hold/service.ts`
- `packages/engine/src/gates/application/answer-gate.ts`
- `packages/engine/src/graph/runner/drive.ts`
