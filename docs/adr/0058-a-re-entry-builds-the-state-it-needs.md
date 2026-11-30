# 58. A re-entry builds the state that the walk needs

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A run can be entered again: a resume, a restart of a step, a run again from a node. The thread
does not always have what the walk needs. The daemon can die before the first checkpoint. A
Join can have closed its round. A harness can have lost its conversation.

LangGraph leaves `getState().next` empty after a re-interrupt on a resume.

## Decision

1. **A thread without a checkpoint is entered again with a state from the log.** The state has
   the inputs, the stop time, the committed visits of every top-level node (`loggedVisits`), the
   node outputs for templates and the edge counts. Without it, every node with a step in the log
   looks uncommitted. A Call later in the flow would then open a finished step again,
   `{{node.output}}` would render empty, and edge `max` counts would start over. Bodies get new
   namespaces and read their scope from the log. The last visit of the node that is entered
   again stays uncommitted.
2. **A jump to a node whose Join round is closed opens the next round of that Join.** That node
   is the Join itself, or a node of a branch. Without a new round, the Join sees a round that it
   closed and does nothing, and the walk stops without an end. A jump to the Join keeps every
   arrival. A jump to a branch keeps the arrivals of the other branches, and that branch arrives
   again. A `first` Join keeps none, so it waits for the next arrival. Nothing is written when
   the round is still open.
3. **Call each clears `pending` when it goes back to itself for the next element.** `route()`
   does the same. A resume through the park node set `pending`, and the next entry must not read
   it again.
4. **A resume of a session that fails before a single turn starts a new session.** The harness
   has no conversation to continue: the session ended before its first turn, or another computer
   keeps it.
5. **A test reads the interrupt, not `getState().next`, after a re-interrupt on a resume.** The
   interrupt is streamed and is in `tasks[].interrupts`. That is the fact.

## Consequences

- A new field of the graph state that a node reads after a re-entry must come from the log in
  the seed too.
- A new session after a failed resume does not know what the old one said. The prompt of the
  step is what it gets.
- Decision 5 can go when LangGraph fills `next` after a re-interrupt.

## Where

- `packages/engine/src/graph/runner/reentry.ts`
- `packages/engine/src/graph/branches/branches.ts`
- `packages/engine/src/graph/nodes/compose/call-each.ts`
- `packages/engine/src/graph/nodes/agent/session.ts`
- `packages/engine/src/graph/nodes/decide/gate-node.test.ts`
