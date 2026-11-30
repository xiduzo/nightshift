# 150. The cost record of help skips a check and remembers the Improver's chats

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The daemon keeps one record for each answer of a built-in agent that spent something
(ADR 35, ADR 36). The record names the agent. A chat starts as the Builder's or the
Improver's. A later message in the same chat does not say whose chat it is. The
assistant keeps at most 100 chats.

A person can also check a built-in agent, to test the setup.

## Decision

1. **A check is not recorded.** A check is a test of the setup. Its few cents are not
   help.
2. **A chat that became the Improver's stays the Improver's.** The record keeper
   remembers the thread ids of those chats. When the assistant continues such a chat,
   the cost goes to the Improver.
3. **It remembers 1000 chats, and forgets the one used longest ago first.** The
   assistant keeps at most 100 chats. So a chat that the assistant still continues is
   always among the remembered ones.

## Consequences

- The Spend page shows no cost for a check.
- The memory is in the process. After a restart, a continued Improver chat counts as
  the request says.
- When the assistant keeps more chats, the 1000 must stay above that number. Else the
  cost of a long Improver chat goes to the Builder.

## Where

- `packages/daemon/src/assistant/recording.ts`
