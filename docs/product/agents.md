# Agents: product decisions

This page holds the product decisions about agents: how a person installs an agent CLI,
the built-in agents of Night Shift, and who answers for them. PD n was ADR n until
2026-11-30.

## PD 25. Night Shift installs an agent CLI with the vendor's installer, on this computer, after you confirm

Decided 2026-11-12. Built, 2026-11-12, in wave 2, lanes G1, G2 and G4
([the record](../research/any-domain-2026-11.md), Q12, Q22).

An Agent node runs an agent CLI: Claude Code, Codex, OpenCode, pi or a custom agent.
Night Shift found a CLI on the PATH and checked its version and its sign-in
(`checkHarness`). It never installed one. A person had to open a terminal, run the
vendor's install command, run the CLI once to sign in, and come back to the Agents page.
Night Shift now serves anyone, not only developers (Q2). Q12 asks for a guided setup like
"Set up git": install one agent CLI and sign in, with no terminal. Agents stay harness
CLIs.

The vendors document a native installer:

- Claude Code: `curl -fsSL https://claude.ai/install.sh | bash`. It asks nothing, refuses
  sudo, and puts `claude` in `~/.local/bin`. `claude auth login` opens the browser, and
  the person may paste a code.
- Codex: `curl -fsSL https://chatgpt.com/codex/install.sh | sh`. It uses no sudo and puts
  `codex` in `~/.local/bin`. It asks two questions unless `CODEX_NON_INTERACTIVE` is set.
  `codex login` waits for the browser.
- pi: the installer asks questions through `/dev/tty`, needs Node, and may use sudo. It
  signs in only inside its own interface.

Decisions:

1. **The vendor's own installer.** Night Shift runs the command the vendor documents, as
   the person reads it on the screen. It does not use Homebrew for an agent: the native
   install updates itself and needs no administrator.
2. **Fixed data only.** Each harness record holds its setup. That is the install script (a
   fixed https address), the shell, extra variables, the bin folder and the sign-in
   command. It also names the hosts a sign-in address may point at, and pipes or a
   terminal. No part of a request goes into what runs. A request names only the harness.
3. **After you confirm, on this computer.** The screen shows the exact command and its
   source before it runs. The API refuses a request from another computer. It refuses when
   Night Shift runs in a container, because the install would not last a restart. It
   refuses on a system other than macOS and Linux.
4. **Never as an administrator.** The installer runs in a session of its own, with no
   input and no terminal, so it cannot ask for a password. A timeout of 10 minutes stops
   it and every program it started. A failed install keeps the end of its output for the
   details.
5. **The CLI signs itself in.** Night Shift runs the CLI's own sign-in command. The CLI
   opens the browser. Night Shift reads the output only for the sign-in address on a
   vendor host and for a question that asks for a code. It sends a pasted code to the CLI.
   It never stores or logs the output. A sign-in signs in the CLI's default account, so
   the person's own use of the CLI shares it.
6. **Then a profile.** After a sign-in, Night Shift checks the CLI again. That check notes
   `agent.checked`, so no new usage event is needed. It adds the harness and an Agent
   Profile on it, as "Set up" does for a found program. A harness with a profile keeps it.
   The profile takes the `agentPermissionMode` setting.
7. **The PATH.** The desktop app and the `nightshift` binary put `~/.local/bin` first on
   the PATH when the folder exists and the PATH lacks it. The setup does the same after an
   install.
8. **Version 1 is Claude Code and Codex.** pi stays "found and added" until its installer
   and its sign-in work without a terminal.

Rejected:

- **A command for the person to run** (the "Set up git" way on Linux). The person still
  needs a terminal, and Q12 asks for none.
- **Homebrew for every agent.** The cask does not update itself. It is absent on Linux and
  on many Macs, and it can ask for an administrator password.
- **A terminal emulator in the window.** The person sees a terminal, and the UI copy rules
  ask for plain words. A terminal of its own (Bun's `terminal` option) stays behind a flag
  per harness, for a CLI that refuses to sign in without one.
- **Night Shift's own sign-in.** Night Shift would keep the vendor's tokens. The CLI
  already keeps them in the Keychain or its own folder. A second copy only adds risk.

Consequences:

- Night Shift downloads and runs code from the vendor's server. The address is fixed and
  https, and the person confirms first. `SECURITY.md` says so.
- A reload or a restart of Night Shift stops an install or a sign-in that runs. The person
  checks again.
- The Codex installer adds `~/.local/bin` to a shell profile only when the PATH lacks it.
  Night Shift's own PATH often has it already. So the person's terminal may not find
  `codex`, but Night Shift finds it.
- A second account per CLI (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`) and a sign-in of a Host
  (`claude setup-token`) come later.
- A real sign-in did not yet prove that each CLI signs in with plain pipes. The owner
  checks it by hand (lane G1 notes). A CLI that needs a terminal switches its `signInIo`
  to `terminal`.

## PD 35. Night Shift has six agents of its own

Decided 2026-11-13. Built, 2026-11-13 (98679c2b and the commits after it). The note "Agent
positioning and access" (13 November 2026) holds the research and the sketches.

One helper appeared under seven labels: "Ask an agent", "Ask why", "Improve the flow",
"Improve with an agent", "Build with an agent" and "Suggest …". Each button was made by
hand. The first message of a chat was a string in the web app or in the client package.

Five rules in five places chose the model behind a button:

- A picker under each prompt box, kept in the browser. Then the setting "Profile for
  help". Then the first profile that worked.
- "Ask why" ignored the picker.
- A Decision by a model read a setting, a Model Profile, or the node.
- The brief of a Gate ran on one provider, fixed in code. A person without that key got no
  brief and could not change it.
- Meaning search had its own setting.

The prompt and the tools of each helper sat in three code paths. No list said which button
starts which agent with which tools. A helper session had no turn limit and no budget. Its
cost showed once and then was gone.

Two different things can answer, and the product blurred them. An agent is a program that
works in turns and can take tools (a Harness). A model gives one answer to one call (a
Decider).

Decisions:

1. **Six built-in agents, in one list.** `BUILTIN_AGENTS` in `packages/flows` names them:
   Builder, Improver, Explainer, Field writer, Decider, Brief writer. Each has a fixed job.
   The product owns its prompt and its tools. No API route returns a prompt.
2. **Each agent says what can answer for it.** The Builder and the Improver need an agent
   that takes Night Shift's tools. The Explainer and the Field writer take an agent or a
   model. The Decider and the Brief writer take a model.
3. **The person chooses who answers, per agent.** The setting `builtinAgents` of a computer
   keeps one answer for each agent: an agent (a profile, or a Harness and a model) or a
   model (a Model Profile, or a Decider and its model). The save refuses a kind that the
   agent does not take. An agent without a choice follows its computer: the old "Profile
   for help", then the first profile that works. The Decider and the Brief writer without
   a choice run on TypeSafe, as before.
4. **The choice is per computer.** A Host has its own. "Ask why" from a phone uses the
   Host's Explainer.
5. **One job runs two ways.** The Explainer and the Field writer send the same prompt and
   the same answer shape to an agent session or to one model call (`runReportSession`). A
   model reads no files.
6. **The chat is the Builder or the Improver.** The entry decides. A chat about a run, or
   one that an improve button starts, is the Improver's, and it stays so. The Builder
   reads no run.
7. **Every tool has a tier, and every agent a tool list.** `read`, `propose` or `act`
   (`packages/agents/src/assistant/catalog/domain/builtin-tools.ts`). A session gets
   exactly the tools that its agent lists. No built-in agent holds a tool of the `act`
   tier. A table test holds this. The terminal server publishes the tier as MCP
   annotations.
8. **An answer has limits.** Each agent names the most turns and the most money of one
   answer. The session stops there, and the person can ask again.
9. **A read-only session cannot reach the web.** The deny list of Claude Code names
   WebFetch and WebSearch. What such a session reads is private.
10. **A button names an entry, not a prompt.** `AGENT_ENTRIES` maps each place in the
    product to its agent and its label. A chat request carries the entry. The first
    message comes from `entryOpening`, which the page and the agent both read.
11. **A node that names no decider follows the Decider of its computer**, when the person
    chose one. So does a Gate's brief with the Brief writer. A node that names a decider
    or a profile keeps it.
12. **The cost of help is kept.** Each answer of the Builder, the Improver, the Explainer
    and the Field writer writes one record. Spend shows it as "Help".

Consequences:

- The picker under the prompt box went from the chat, from Suggest and from "Ask why".
  Settings was the one place that decides. PD 38 changes this. A quick run keeps its
  picker: it is a real run.
- The setting `assistantProfile` has no field. It stays as a fallback, so an old choice
  keeps its effect.
- A person with only a local model and no agent gets "Ask why", "Suggest", Decisions and
  Gate briefs. "Build" and "Improve" wait for an agent.
- A flow file and the flow format do not change.
- `nightshift mcp` is not a built-in agent. It still holds the `act` tools, with the
  person's rights. Access levels for it are a later decision.

Not decided:

- Limits per Space and per project, and the helper on a Host by role.
- An action that a built-in agent starts after the person confirms it.
- Whether a small local model writes a good answer for the Explainer. This needs a trial
  on real runs.

## PD 38. The message box can pick who answers

Decided 2026-11-14. Built, 2026-11-14. Changes the consequence of PD 35 that removed the
picker under the prompt box.

PD 35 made Settings the one place that chooses who answers for each built-in agent. The
chat and the Suggest popovers lost their picker. The chat showed the choice only as a
quiet link in its header.

A person often wants another model or effort for one ask: a stronger model for a hard
change, a cheap one for a small field. They had to change Settings, ask, and change it
back. Quick run already has the menus for this under its prompt box.

Decisions:

1. **Settings holds the default.** The choice of PD 35, decision 3 stays. It answers when
   the person picks nothing.
2. **Every place that asks a built-in agent shows who answers.** The chat (Builder,
   Improver) and Suggest (Field writer) have the menus of quick run under the text: the
   agent, and the effort. "Ask why" (Explainer) has them beside its button. The phone has
   the rows "Answers with" and "Effort" above it. The menu starts on **Default**, which
   shows what answers in Settings.
3. **A pick holds for that place only.** It holds in the open chat until **New chat**, in
   a Suggest popover until it closes, and beside "Ask why" while the page is open.
   Settings does not change. **Default** goes back. **Change the default…** opens the
   agent's page in Settings.
4. **A pick changes who answers, never the job.** The built-in agent keeps its prompt, its
   tools, its limits and its kind. The menu offers only what the agent takes. That is an
   agent with Night Shift's tools for the Builder and the Improver. It is an agent or a
   model for the Field writer and the Explainer.
5. **The request says who answers.** The web sends what the menu shows, the default
   included. So a chat that had another agent comes back to the default. A suggestion and
   an "Ask why" request take a model too (`modelAnswer`). A request that picks nothing
   still gets the choice in Settings.

Consequences:

- The link with the default in the chat header is gone. The menu in the message box shows
  it.
- The phone asks the Host, so its rows list the Host's agents and models. Only an owner of
  the Host gets the lists. Anyone else asks with the default.
- An older daemon or Host ignores a pick. It answers with its choice in Settings.
- The Learner, the Decider and the Brief writer have no place where a person asks them.
  They keep the choice in Settings.

## PD 69. A step gets Night Shift's tools, the connections of its node and the servers of its project, and no MCP server of the person

Decided 2026-12-12 by the owner (decision D18 of the performance series). Built 2026-12-12.
The audit behind it is in `docs/research/perf-2026-12.md`.

An agent CLI loads the setup of the person who installed it. On Claude Code that setup can
hold many MCP servers: the person's own, those of plugins, and the connectors of the
person's claude.ai account. Each step loaded all of them. A step paid for their tool names
in each model call, and it waited for each server before its first turn. A flow could also
work only because of a server that one person has. Such a flow fails on a Host and for a
teammate.

1. **A step gets three kinds of tools.** Night Shift's own tools, the connections that its
   node or its profile names, and the MCP servers of the project's `.mcp.json` file.
2. **A step gets no MCP server of the person.** Not the servers that the person added to
   the agent, not the servers of a plugin, and not the connectors of an account.
3. **The rest of the person's setup stays.** The skills, the person's `CLAUDE.md`, the
   memory, the hooks and the permission rules load as before.
4. **The project's servers stay, because they are part of the project.** The file is in the
   repository, so each person and each Host gets the same servers. Claude Code has no
   switch that keeps them and drops the person's servers. So Night Shift reads the file
   and passes its servers itself. A server that the person or the project turned off
   (`disabledMcpjsonServers`) stays off. A connection of the node wins over a project
   server with the same name.
   Night Shift reads the off list from the settings of the person and from the two
   settings files in the copy of the project. It does not read managed settings: a server
   that only an organization policy turns off still loads in a step.
   Night Shift reads the file only when it is a regular file in the copy of the project,
   of 1 MB at most. It does not follow a link, and it does not wait for a file that gives
   no data. Such a file gives no servers, and the log of Night Shift on that computer
   says why.
5. **The same rule on a desktop and on a Host.**
6. **The built-in agents do not change.** When an agent answers for the Builder, the
   Improver, the Explainer, the Field writer or the Learner, it already got Night Shift's
   tools only. So did the check of a new agent. They get no server of the project.
7. **Only Claude Code has the switch.** Codex, OpenCode, Copilot, Gemini, Cursor, Grok
   Build and a custom agent load the MCP servers of their own setup as before. They have
   no switch that drops those servers and keeps the servers of the session. pi has no MCP
   servers.
8. **A flow that used a server of the person must name it.** Add the server as a
   connection, and add the connection to the node or to its profile. When a step calls a
   tool that it does not have, the agent gets the answer "No such tool available" with the
   name of the tool. The step does not stop there: the agent goes on and reports. The
   transcript of the step shows the call and the answer.

Measured on one Mac with 17 MCP servers of a person, on Claude Code 2.1.346: the first
model call of a step read 51,610 tokens before and 31,983 after. The time from the prompt
to the first model message went from 5.0 s to 1.1 s.

Rejected:

- **Drop the servers of the project too.** It is the smallest change. But a project that
  has a `.mcp.json` works today on each computer, and it would stop.
- **Drop the skills list too.** It is the larger part of the start of a step. A step can
  need a skill that its node does not name, and nothing tells the author which.
- **Turn the person's servers off by name on the other agents.** Night Shift would read
  the config files of each agent CLI, and each new place for a server would be a new hole.
- **A warning before the run when a prompt names a tool that the node does not have.** A
  prompt names a tool in free text. A check would guess.

Consequences:

- A flow that used a tool of a personal MCP server on Claude Code now gets "No such tool
  available" at that call. The fix is rule 8.
- A step on Claude Code starts faster and reads fewer tokens in each model call. The gain
  grows with the number of servers that the person has.
- A step on a Host and a step on a desktop see the same MCP tools, when the project and
  the connections are the same.

