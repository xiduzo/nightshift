# 85. The MCP tools are a few tools for the jobs of an agent, and an agent never handles a secret value

Status: accepted. Recorded 2026-12-16.

## Context

`nightshift mcp` and `/mcp` on a Host (ADR 84) serve one set of tools. Each tool calls a procedure
of the router as its Person, so the procedure's own checks decide (`terminalPort`).

The router has more than 260 procedures. An agent that builds and runs flows needed one thing it
could not do: give a flow a schedule. It had to stop and ask the person to do it in the web app.

Two ways were open:

- Expose the router as a whole, with a few generic tools (list, describe, call).
- Add a tool for each job an agent does, and leave the rest to the web app.

Every tool and its description goes into the context of the agent on each turn. A large or generic
set makes the agent choose worse and costs tokens. Some procedures are dangerous in the hands of an
agent that a prompt can steer, even when its Person may call them: a sign-in, a pairing, who is in
a Space, where notifications go, the settings of the computer.

A secret value that an agent gives to a tool is in its chat: in its transcript, its logs and the
provider's history.

## Decision

1. **A tool is a job of an agent, not a procedure.** A tool may call several procedures. A job
   that agents do not do, or that a person does once in the web app, gets no tool.
2. **There is no generic tool over the router.**
3. **The schedules have three tools:** `list_schedules`, `save_schedule` and `remove_schedule`.
   `save_schedule` changes one schedule by its id, and answers with its next start times. When
   Night Shift finds an error in the new schedules, it saves the schedules as they were.
4. **`start_run` takes `again`, a run's id.** It starts a failed, stopped or interrupted run again
   with the newest flow, and keeps the finished steps that did not change. It is not a tool of its
   own.
5. **`list_skills` is gone. `list_tools` gives the skills too:** everything a node can use besides
   a profile, in one answer.
6. **No tool sets or reads a secret value.** `check_flow` and `save_flow` name each secret the flow
   uses that Night Shift does not have in the project, the Space or this computer. The agent asks
   the person to save it in the web app.
7. **No tool signs in, pairs a computer, invites a person, changes a role, registers a screen for
   notifications, or saves the settings of a computer.**

## Consequences

- The set has 18 tools. A new tool needs a job that agents do often, and it replaces a tool when it
  can.
- A schedule save replaces all schedules of a project (`schedules.save`). Two saves at the same time
  can lose one change. The web app does the same.
- The check for a missing secret does not know where a step runs. A secret on another computer can
  be named as missing, and a Personal secret does not work on a Host. It is a hint, not an error.
- A project, a secret value and the settings stay in the web app.

## Where

- `packages/agents/src/assistant/adapters/out/tanstack-terminal-tools.ts`
- `packages/agents/src/assistant/adapters/out/terminal-schedule-tools.ts`
- `packages/agents/src/assistant/domain/terminal-schedules.ts`
- `packages/daemon/src/assistant/terminal-port.ts`
