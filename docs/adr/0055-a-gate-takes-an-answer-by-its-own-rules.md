# 55. A Gate takes an answer by its own rules

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

An answer to a Gate can come from the app, from the phone or from the lock screen of the phone.
A push shows the buttons of the lock screen. Other Turns of the same run can come at the same
time as the answer. A model can write the brief of a Gate, and that takes time.

## Decision

1. **A rule that reads the log runs inside the Turn of the run.** No other Turn comes between
   the rule and the answer. Each rule reads the shape of the run that it needs. The fold of the
   run log fits.
2. **A Gate takes an answer from the lock screen only when its author marked it for the lock
   screen, and the choice is one of its own.** The push that shows the buttons is not proof of
   that. The refusal says `gate-closed` when the Gate is not open or an answer is on its way.
   It says `needs-app` when the answer needs the app.
3. **The deadline of a Gate counts from before the model writes the brief.** The call of the
   model does not move the deadline.

## Consequences

- A new rule for an answer that reads the log goes in the Turn, not in the caller.
- A changed or forged push cannot answer a Gate that its author did not mark.
- A slow brief leaves the person less time before the deadline.

## Where

- `packages/engine/src/gates/domain/answer.ts`
- `packages/engine/src/gates/domain/lock-screen.ts`
- `packages/engine/src/graph/nodes/decide/choosers/person.ts`
