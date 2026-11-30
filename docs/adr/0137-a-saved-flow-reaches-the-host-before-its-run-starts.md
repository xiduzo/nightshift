# 137. A saved flow reaches the Host before its run starts

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

When a Host keeps a Space, a run of a saved flow starts from the Host's copy
of the flow. The flow documents reach the Host over the document channel.
The start goes as a call. A person can save a flow and start it a moment
later, and the start can arrive first.

## Decision

Before this computer asks a Host to start a run of a saved flow, it waits
until the project's flow documents are in step with the Host. These are the
current flows and their history. The wait is 10 s by default (`flowSyncMs`).

- The Host cannot be reached: the start fails as for a Host that is
  unreachable.
- The wait ends without the flows in step: the start is refused as
  `unavailable`. The words tell the person to start the run again in a
  moment.
- A quick run carries its flow, so it does not wait.

## Consequences

- A run never starts from an older copy of a flow that the person just
  saved.
- A start can take up to 10 s longer when the document channel is slow.
- A new kind of start that names a saved flow must wait in the same way.

## Where

- `packages/devices/src/relay/relay.ts`
