# 185. A custom agent keeps its slug

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A person can add a custom agent on the Settings page and change it later. A flow
names a custom agent by its slug.

## Decision

The slug of a custom agent never changes. The procedure that saves a custom
agent adds one, or changes one that `previousSlug` names. A change keeps the
slug, so a flow that names the agent keeps working.

## Consequences

- A person can change every other field of a custom agent without a change to a
  flow.
- A change of a slug would break each flow that names the agent.

## Where

- `packages/api/src/settings/harnesses.ts`
