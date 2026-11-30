# 98. The default decider moves for new nodes only

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Decision node made by a model names a decider, or names none. The best default depends on
the computer: a person can have a key for TypeSafe Jev, or only Ollama, which needs no
account (Q22). Flow files without a decider exist. A default that changes what those files
mean would change a flow that nobody edited.

## Decision

1. **A new Decision node starts on the effective decider.** It is the decider the person
   saved. Without a saved one it is TypeSafe Jev when its key is set, else Ollama on this
   computer.
2. **Only new nodes follow it.** A node that names no decider still reads TypeSafe from
   `decisionDecider` of `@nightshift/flows`. So no flow file changes.
3. **The screens read the effective default.** An unsaved decider shows as the effective
   default, as its value and as its default (`withEffectiveDecider`).

ADR 35, decision 11, adds one rule on top: a node that names no decider follows the Decider of
its computer when the person chose one.

## Consequences

- The editor must write the decider into each new node. A node without one does not follow
  the effective default.
- The stored default of the `decisionDecider` setting stays `typesafe`.
- A change of the fallback in `decisionDecider` changes what existing flow files mean.

## Where

- `packages/engine/src/settings/settings/domain/effective-decider.ts`
