# 56. The contract of the engine names plain data only

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A call to a Device can cross a wire: a Host or a placed Device runs the work. A Device can be
an older build that does not know a new field. Values of a secret and the settings of the
profile of another Person must not leave their Device. Inside the engine, no ring of a slice may
name a database type (ADR 40).

## Decision

1. **Every input and output of the Device port is plain data, an `AbortSignal`, or an async
   iterable of plain data.** So a call can cross a wire.
2. **Values that must not leave a Device stay on it.** The input names connections and carries
   `${NAME}` references. The Device expands them where its tools start.
3. **A profile that is the Offer of another Person is resolved on the Device that offers it.**
   The run resolves the profile of a node when it starts, but not this one. The Walker never
   learns its settings.
4. **A list of knowledge folders travels in a field of its own, `knowledgeOnly`.** A Device
   that does not know the field gives no knowledge, never the whole folder.
5. **A refusal crosses the wire as a code, and the class is made again on the other side.**
   `NotOnThisComputer` is for a call that needs the folder of the project on this computer. A
   feature finds it by its class. A Host or a placed Device sends it with its code, and
   `@nightshift/devices` makes the class again.
6. **`COMMAND_KINDS` repeats the enum of the database (`run_command.kind`), in its order.** The
   contract then reads no schema. `command.test.ts` fails when the two differ.
7. **The statements of one `db.batch` are an opaque type, `RowBatch`.** A port names it. The
   adapter that makes the statements casts them to it, and the adapter that runs the batch
   casts them back.

## Consequences

- A function, a class instance or a handle cannot be in the Device port.
- A new field that narrows what a Device may give is a field of its own. An older Device must
  then give less, never more.
- A new kind of command changes two lists. The test names the one that was missed.
- A cast of `RowBatch` outside a database adapter breaks decision 7.

## Where

- `packages/engine/src/device/types.ts`
- `packages/engine/src/graph/nodes/agent/session.ts`
- `packages/engine/src/contract/not-on-this-computer.ts`
- `packages/engine/src/contract/command.ts`
- `packages/engine/src/contract/command.test.ts`
- `packages/engine/src/contract/rows/row-batch.ts`
