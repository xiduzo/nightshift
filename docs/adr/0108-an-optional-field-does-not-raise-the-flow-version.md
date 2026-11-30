# 108. An optional field does not raise the flow version

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A flow has one version, and Night Shift reads only the current one (ADR 43). A new version
is a cost for every install. Some new fields change nothing for a Night Shift that does not
know them.

## Decision

A field that a Night Shift without it can ignore is optional, and the flow version stays
the same. A flow without the field keeps its file as it is. Three fields follow this rule:

1. **`devices` of a flow.** The Devices that run the steps of the flow, the first one first
   (ADR 17). Without a list a run goes to the Host. A Night Shift that does not know the
   field reads the flow the same.
2. **`sections` of a flow.** Frames around nodes, for the editor only. A Night Shift that
   does not know them still runs the flow the same.
3. **`lockScreen` of a Gate.** A file without it reads as false. The field is for a Gate
   `by: "person"` with exactly two options. Its notification on a phone shows Approve (the
   first option) and Reject (the second), so the person answers from the lock screen.
   Without it, which is the default, the notification opens the app. The app checks it is
   you before the answer goes.

## Consequences

- A new field raises the flow version only when a Night Shift without it would run the
  flow in a different way.
- The lock screen answer is a choice the person makes for each Gate. The default keeps the
  check of the person.
- A lock screen Gate has exactly two options, because the notification has two buttons.
- The `variables` field is optional for the same reason: a flow without variables keeps
  its file.

## Where

- `packages/flows/src/flow/schema/flow.ts`
- `packages/flows/src/nodes/decide/decision.ts`
