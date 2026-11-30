# 53. A flow keeps the name that it is stored with

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Flows call each other by name: a Call names its flow, and the starters that ship with Night
Shift call each other. Two sets of flows can meet in one Project. That happens when a Project
maps onto a Project of another Space, and when the starters are saved in a Project that has
flows. The document of the destination is sometimes not all here: a split of a Project whose
flows still wait for the Host.

## Decision

1. **A merge keeps every flow and every revision of both documents.** Each flow keeps its id,
   so the history of each flow of the source joins the history of the destination.
2. **The flows of the destination keep their names.** A flow of the source with the name and
   the content of a flow there keeps its name, and a read takes the older of the two.
3. **Another flow of the source with a name that the destination has takes the next free name
   (`triage-2`), and keeps it.** The name is stored. So it does not change when the other flow
   goes. Its schedules follow it.
4. **A schedule that the destination has as it is, is one schedule.** One with the id of
   another schedule there takes the next free id. A Person of the source gets their id in the
   destination, on schedules and on revisions.
5. **A merge into a document that is not all here keeps what it adds apart.** Each schedule
   takes an id of its own and is off. Each flow takes a name of its own too. Its schedules and
   the Calls of the flows that came with it follow.
6. **A merge that runs again changes nothing.**
7. **A starter whose name the project has is skipped.** Its flow stays as it is. No starter
   takes another name, because the starters call each other by name. Each saved starter is a
   revision of kind `import`.

## Consequences

- After a merge, a flow can have a name with a number that no other flow explains any more.
- After a split, a person turns the schedules on again.
- A project with a flow that has the name of a starter gets the other starters. Their Calls
  then reach the flow of the project.
- A name that is computed at each read would break the Calls and the schedules that hold it.

## Where

- `packages/engine/src/flows/store/domain/flow-merge.ts`
- `packages/engine/src/flows/wire.ts`
