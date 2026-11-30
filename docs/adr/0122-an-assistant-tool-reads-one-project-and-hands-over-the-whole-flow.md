# 122. An assistant tool reads one project and hands over the whole flow

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The chat in the editor gives an agent tools. The history tools answer questions about
cost, failures and change over time. Other tools hand the agent a flow to change.

Two risks come with them. An agent that names a project could read another project. And
an agent that gets a flow without its canvas data sends a proposal without it: the
Sections and the layout of the person are gone.

## Decision

1. **A history tool only reads, and only the project of the chat.** The `HistoryPort` is
   made for one project. No tool takes a project from the agent.
2. **What a history tool returns is data.** It comes from runs and from people. The prompt
   says so, so the agent does not follow it as an instruction.
3. **A flow that the agent can change keeps its canvas data.** `flowJson` keeps the
   positions and the Sections by default. `canvas: false` leaves them out, and it is only
   for a prompt about one field.

## Consequences

- A history tool that must read another project needs a new port, made for that project.
- A new tool that hands over a flow for a change must not pass `canvas: false`.
- A new history tool that writes breaks point 1. ADR 35 gives each tool a tier.

## Where

- `packages/agents/src/assistant/adapters/out/tanstack-history-tools.ts`
- `packages/agents/src/assistant/suggestion/domain/flow-text.ts`
