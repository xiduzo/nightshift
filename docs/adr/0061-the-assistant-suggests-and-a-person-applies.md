# 61. The assistant suggests, and a person applies

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The assistant is an agent on this computer that helps a person build a flow while they edit
it. It answers with a suggestion for one field, or with a chat that may propose a new
version of the flow. A person can pick which agent answers (PD 38). The chat gives the
agent tools: history tools for cost, failures and change over time, and tools that hand
over a flow to change.

Five facts shape the contract:

- A picked Agent Profile has a permission mode, CLI tools and connections.
- An agent that names a project could read another project.
- An agent that gets a flow without its canvas data sends a proposal without it. The
  Sections and the layout of the person are gone.
- An agent that writes the whole flow again often gives the same edge a new id.
- A Markdown renderer drops a link with an unknown protocol, such as `step:`. It keeps a
  fragment.

## Decision

1. **The assistant never writes a flow file.** It works at design time only. It suggests,
   the person applies, and the person saves. At run time a model still never changes the
   graph.
2. **The session is read only, whatever the choice.** The permission mode, the CLI tools and
   the connections of a picked profile never apply. A pick changes who answers, not what
   the session may do. `docs/steering/TECH.md` ("Agents, harnesses and the
   assistant") says how each harness keeps a session read only.
3. **A history tool only reads, and only the project of the chat.** The `HistoryPort` is
   made for one project. No tool takes a project from the agent.
4. **What a history tool returns is data.** It comes from runs and from people. The prompt
   says so, so the agent does not follow it as an instruction.
5. **A flow that the agent can change keeps its canvas data.** `flowJson` keeps the
   positions and the Sections by default. `canvas: false` leaves them out, and it is only
   for a prompt about one field.
6. **The diff matches an edge by id, then by `from`, `outcome` and `to`.** The diff
   compares the draft of the editor and the proposal of the assistant. An edge with a new
   id and the same ends is not a change. Nodes and Sections match by id. Inputs, outputs
   and variables match by name.
7. **The assistant cites a step as a fragment.** The citation is a Markdown link to
   `#step-<stepId>`, because the renderer keeps a fragment.

## Consequences

- No code path of the assistant may save a flow. A proposal reaches the flow only through
  the person.
- A profile that gives write access gives none to the assistant.
- A history tool that must read another project needs a new port, made for that project.
- A new history tool that writes breaks point 3. PD 35 gives each tool a tier.
- A new tool that hands over a flow for a change must not pass `canvas: false`.
- A diff that matched edges by id only would mark each edge of a rewritten flow as removed
  and added.
- A citation with a protocol of its own would lose its link in the chat.

## Where

- `packages/flows/src/assistant/contract/assistant.ts`
- `packages/flows/src/assistant/contract/citation.ts`
- `packages/flows/src/assistant/changes/diff.ts`
- `packages/agents/src/assistant/adapters/out/tanstack-history-tools.ts`
- `packages/agents/src/assistant/suggestion/domain/flow-text.ts`
