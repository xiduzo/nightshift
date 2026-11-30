# 109. The assistant suggests, and a person applies

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The assistant is an agent on this computer that helps a person build a flow while they edit
it. It answers with a suggestion for one field, or with a chat that may propose a new
version of the flow. A person can pick which agent answers, as an Agent node picks its
agent (ADR 38).

Three facts shape the contract:

- A picked Agent Profile has a permission mode, CLI tools and connections.
- An agent that writes the whole flow again often gives the same edge a new id.
- A Markdown renderer drops a link with an unknown protocol, such as `step:`. It keeps a
  fragment.

## Decision

1. **The assistant never writes a flow file.** It works at design time only. It suggests,
   the person applies, and the person saves. At run time a model still never changes the
   graph. The person keeps control of what a flow does.
2. **The session is read only, whatever the choice.** The permission mode, the CLI tools and
   the connections of a picked profile never apply. A pick changes who answers, not what
   the session may do.
3. **The diff matches an edge by id, then by `from`, `outcome` and `to`.** The diff
   compares the draft of the editor and the proposal of the assistant. An edge with a new
   id and the same ends is not a change. Nodes and Sections match by id. Inputs, outputs
   and variables match by name.
4. **The assistant cites a step as a fragment.** The citation is a Markdown link to
   `#step-<stepId>`. It is a fragment, not a protocol, because the renderer keeps a
   fragment.

## Consequences

- No code path of the assistant may save a flow. A proposal reaches the flow only through
  the person.
- A profile that gives write access gives none to the assistant.
- A diff that matched edges by id only would mark each edge of a rewritten flow as removed
  and added.
- A citation with a protocol of its own would lose its link in the chat.

## Where

- `packages/flows/src/assistant/contract/assistant.ts`
- `packages/flows/src/assistant/contract/citation.ts`
- `packages/flows/src/assistant/changes/diff.ts`
