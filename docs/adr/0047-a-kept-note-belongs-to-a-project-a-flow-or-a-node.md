# 47. A kept note belongs to a project, a flow or a node

Status: accepted, 2026-11-29. Built, 2026-11-29 (engine and API). The pages come later.

## Context

Since ADR 46, an Agent step gets the notes that people kept before it starts: at most 12
notes and 2 000 characters. Every kept note belonged to the whole project. A note about
one flow ("The import needs the VPN") then went to the agents of every other flow. It
took a place under the limit that a note for those agents needed.

The Learner (ADR 37) reads one run of one flow, and its evidence names the nodes that
failed. It knows how far a note holds better than a person who reads the note later.

The owner asked to use LangChain and LangGraph technology where it fits. LangGraph has
an interface for long-term memory by namespace: `BaseStore`.

## Decision

1. **Three scopes.** A kept note is of the project, of one flow, or of one node of a
   flow. A node is named as `node_memory` names one: the flow that the run started from,
   and the node's path. The path is the Subflow nodes from that flow and then the node.
2. **The scope is the path of the file, never the text.**

   | Scope | Folder |
   | --- | --- |
   | project | `learnings/accepted/` |
   | flow | `learnings/accepted/flows/<flow>/` |
   | node | `learnings/accepted/flows/<flow>/nodes/<node>/.../` |

   A flow name and a node id pass the rule for a name in the knowledge folder as they
   are, so no part is encoded. A file directly in `learnings/accepted/` is of the
   project. That is the shape of every note kept before this decision: no data changes.
   A file in a folder that is no flow's or node's is of the project too.
   `learning-scope.ts` in the layout of `@nightshift/flows` holds the rules.
3. **A step gets the narrowest notes first.** The notes of its node come first, then of
   the run's top flow, then of the project. In each, the newest come first, under the
   limits of ADR 46. The same words in two scopes are one note, in the narrowest. A step
   of another flow gets no note of this flow. A session outside a run of a flow gets the
   project's notes only.
4. **The step's place travels with its knowledge request.** `knowledgeAt` (`flow`,
   `node`) goes to the Device that runs the session, beside `knowledge` and
   `knowledgeOnly`. It is part of version 4 of the peer protocol.
5. **A LangGraph store reads the kept notes.** `KeptNoteStore` extends `BaseStore` of
   `@langchain/langgraph-checkpoint`, over the files. A namespace is a scope
   (`[projectId, "project"]`, `[projectId, "flow", <flow>]`,
   `[projectId, "flow", <flow>, "node", ...<node ids>]`), a key is the id of a note, and
   the value is `{ text, keptOn, by, file }`. The files stay the only place the notes
   are. The store keeps nothing, so it is never older than the folder. It is our own
   small class behind a LangChain interface, as the vector store of the search is.
6. **The store reads only.** Keep, Tell and Delete write the files in their own use
   cases. They also hold the folder and take the note out of the proposed file. They
   write the header of a new file and the line that says who decided. A `put` of one
   value says none of that. And a delete of a kept note is no feature yet.
7. **A note that waits has its proposed scope on a line under it.** "For the flow
   nightly." or "For the node review/fix of the flow nightly." The line does not start
   with `- `, as the line that says who kept a note does not. So no reader counts it as
   a note. A note with no such line is proposed for the project.
8. **Who proposes which scope.** A step's own `learnings` are for the flow of its run.
   The Learner gives each note a scope: the project, the flow of the run, or one node of
   it by its id. Its prompt asks for the narrowest scope that is true. A note with no
   scope is for the flow of the run. A node is found among the steps of the run, and a
   node the run has no step of gives the flow.
9. **A note must stand alone.** The agent that reads a note does not see the run. The
   Learner's prompt forbids words that need the evidence ("this step", "the run above").
10. **The Learner sees the scopes of the notes the project has.** A note of a flow or a
    node has its scope in front in the evidence. So the Learner does not propose it
    again at another scope.
11. **Keep and Tell take a scope.** `settleNote`, `settleLearning` and `tellLearning`
    take `scope`. Without it, Keep uses the proposed scope and Tell the project. A scope
    must name a flow of the project. For a node, it must also name a path that leads
    from that flow through its Subflow nodes to a node. Any other is refused, and the
    note still waits.
12. **The review kit keeps the proposed scope.** Its shell puts each note in the folder
    of its scope. A file with no scope line goes whole, as before. The shell checks no
    flow: it takes a name that has the form of one, and no name with a `.` or a `/`.
13. **The lists say the scope.** Each learning that waits has `scopes`: the proposed
    scope of each note.

## Consequences

- The agents of a flow no longer get the notes of another flow. The limit of 12 notes
  holds more of what fits the step.
- A note that an agent or the Learner proposes is for one flow unless a person says
  otherwise. A person who wants it for the whole project must say so at Keep. Until the
  pages show the scope, only the API can.
- A flow that gets another name leaves its notes in the folder of the old name. No step
  gets them until a person moves the folder. The same holds for a node that gets
  another id, or that moves into a Subflow.
- A Keep of a note whose proposed flow or node went is refused. The person keeps it for
  another scope, or deletes it.
- A whole file with scope lines does not go whole: only its notes go, under its header.
  Other lines that a Command wrote in such a file do not go.
- A copy of the review kit from before this decision keeps each file whole, for the
  project. Its notes then reach every flow, and the lines of their scopes stay as text.
- The store reads the files of a scope at each step: at most the 500 newest for each
  scope. A project has far fewer.
- The store does not answer `put`, `delete` and `listNamespaces`. A caller of those
  gets an error.

## Not decided here

- The pages that show a scope and let a person change it, on the web and on the phone.
- A scope for the notes close to a note (`nearTo`). Their file names say the folder.
- Moving the kept notes when a flow or a node gets another name.
- A scope for one item of an Each, or for one scope of a Since last run node.
- Which notes to give when a scope has more than the limit holds.
