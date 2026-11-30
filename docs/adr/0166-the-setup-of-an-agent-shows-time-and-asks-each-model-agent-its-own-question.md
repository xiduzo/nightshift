# 166. The setup of an agent shows time, and asks each model agent its own question

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The web app installs an agent CLI with the vendor's installer (ADR 25) and checks Night
Shift's own agents (ADR 35). The installer does not say how far it is. A run asks the model
of the Decider and of the Brief writer each in its own way. The picker of who answers clears
the model before it gives an agent.

## Decision

1. **The bar of an install follows the time.** `installProgress` is
   `90 * (1 - exp(-2 * elapsed / 60 000 ms))`, rounded. The bar moves fast at first, then
   slower, and never goes past 90 % until the install ends. 60 seconds is about how long an
   install takes.
2. **An agent that takes a model never shares a check question.** Agents that the same agent
   or model answers for share one question. The Decider and the Brief writer do not: one
   answer proves nothing for the other, because a run asks each in its own way.
3. **The profile of an agent that became ready opens when the decider step closes.** To open
   it at once would leave the page, and so the setup dialog, in the middle of the path.
4. **The model pick saves only a model.** When the picker clears the model, the pick saves
   nothing. The agent pick that follows saves the answer.

## Consequences

- When an installer reports its progress, the bar can show it and the curve can go.
- A shared question for the Decider and the Brief writer would show a check that passed for
  an agent that nobody asked.
- A save on the cleared model would write "no answer" just before the agent's save.

## Where

- `apps/web/src/features/agents/setup/setup-state.ts`
- `apps/web/src/features/agents/setup/check-state.ts`
- `apps/web/src/features/agents/setup/agent-setup-dialog.tsx`
- `apps/web/src/features/settings/builtin/builtin-agents.tsx`
