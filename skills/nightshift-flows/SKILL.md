---
name: nightshift-flows
description: Write, change, check, run and schedule Night Shift flows through the `nightshift` MCP server, the `nightshift flows` command or the chat in the flow editor. Use whenever the person asks to build, draw, fix or explain a Night Shift flow, a node, an edge, a loop, a Gate or a Subflow, gives you a flow as a JSON file to save, or asks why a run failed, to start or stop a run, to add a schedule, or to answer a Gate that waits. Read it before the first call of a `nightshift` tool, also when the person does not say "flow".
---

# Night Shift flows

Night Shift runs flows: graphs of steps (agents, shell commands, tools, decisions) that do a project's work without a person watching. Nobody is there to correct a step at night, so a flow must be right before it runs. This skill tells you how to write a flow that Night Shift accepts, and how to start, follow and fix its runs.

Night Shift keeps flows, schedules and profiles as its own data, not as files in the project's folder. You read and save a flow only through Night Shift's tools. `get_flow` and `nightshift flows get` give the flow as Night Shift keeps it, and `save_flow` and `nightshift flows save` save one. Each save is a new revision. Never write or commit a file in a `.nightshift/` folder, and do not take such a file as the flow the person has. You may read a JSON file that the person gives you, such as a starter flow, and save it with `save_flow` or `nightshift flows import`.

## How to work

1. **Read before you write.** Read the flows the project has with `list_flows` and `get_flow` of the `nightshift` MCP server. Reuse a flow with a Subflow (`call`) node instead of copying its steps.
2. **Look names up, do not invent them.** A node may name an Agent Profile, a connection, a CLI tool, a skill or another flow. A flow that names one that does not exist cannot run. Use only ones that exist: `list_profiles` and `list_tools` of the `nightshift` MCP server, or ask the person.
3. **Draw the whole flow.** Write the complete JSON document, not a patch: it replaces the flow. Keep the ids, positions and Sections of what you do not change, so the person sees a small diff. Place a new node next to the nodes it connects to.
4. **Keep it tidy in Sections.** Group a flow of more than about six nodes into Sections, one per phase of the work. Put a new node in the Section of its phase. See Sections below.
5. **Check it.** Send it to `check_flow` and fix every error, and every warning about a Section. Another warning can stay when it is on purpose (an outcome that ends the run). Without the MCP server, follow the checklist below, then save it with `nightshift flows save`: it prints the flow's problems.
6. **Hand it over.** In the flow editor, `propose_flow` shows it to the person, who applies or discards it. In a terminal, `save_flow` saves it. A save is an edit of the flow, like a save in the editor. Never save over a flow the person did not ask you to change.

Ask the person when the goal is not clear: what starts the flow, what it must make, and where a person must approve.

In the flow editor, `get_draft` gives the flow as the person has it now, saved or not: base every change on it. To fix a flow after a failed run, call `get_run` first (the run's status, its steps and the end of the failed step's transcript). Explain what went wrong. Then propose the change that prevents it.

In a terminal, the `nightshift` MCP server (`nightshift mcp`) has these tools. Night Shift must run on this computer.

- `list_projects`: the projects, with the one of your folder marked `current`. Every other tool works in that project, or in the one you name in `project`.
- `list_flows`, `get_flow`, `list_profiles`, `list_tools`, `check_flow`: as in the editor. Give `check_flow` the `name` you will save under. `list_tools` gives the CLI tools, the connections and the skills.
- `save_flow` (`name`, `flow`): checks the flow and saves it. Night Shift refuses a flow with errors. `check_flow` and `save_flow` name each secret the flow uses that Night Shift does not have: ask the person to save it in Night Shift, and never ask for its value.
- `start_run` (`flow`, `inputs`): starts a saved flow on this computer, and gives the link where the person follows it. `start_run` (`again`: a run's id) starts a failed, stopped or interrupted run again with the newest flow, and keeps the finished steps that did not change: fix the flow first.
- `list_schedules`, `save_schedule` (`id`, `flow`, `cron`, `time_zone`, `inputs`, `enabled`), `remove_schedule` (`id`): the schedules of the project. `save_schedule` adds a schedule or changes the fields you give, and gives the next start times: check them against what the person asked. Give a new schedule the person's time zone.
- `list_runs` (`status`, `since`, `limit`), then `get_run` (`run`): what a run did, its cost and pull request, and where it failed.
- `stop_run` (`run`, `when`: `now` or `after-step`): stops a run. Stop one only when the person asked you to.
- `needs_me`: the Gates that wait for a person, in every project, with the question and the options.
- `answer_gate` (`gate`, `option`, `note`): answers one of them, and the run continues at once. An answer cannot be taken back: answer only with the option the person chose.
- `search_knowledge` (`query`, `limit`): the files of the project's knowledge (a wiki, web pages, work items) that best match the words, each with its path, title and an excerpt. Every word must match, else some of them. `"a phrase"` keeps words together, `word*` matches a start.
- `read_knowledge` (`path`): one file of the knowledge, by the path `search_knowledge` gives.

Add the server to Claude Code with `claude mcp add nightshift -- nightshift mcp`. Add `--project <id, name or folder>` to work in another project than the one of your folder.

Without the MCP server, the `nightshift flows` command reads and saves the flows of the project of your folder (`--project` for another one):

- `nightshift flows list`: the flows, one per line: name, steps, errors and description.
- `nightshift flows get <name>`: the flow as JSON.
- `nightshift flows save <name> [<file>]`: saves the flow of the file, or of stdin. It prints the flow's problems. A flow with errors saves, but cannot run: fix them and save again.
- `nightshift flows import <file>`: saves the flow of a file as a new flow. It prints the name it got.
- `nightshift flows revisions <name>` and `nightshift flows revision <name> <id>`: earlier revisions of the flow.

Night Shift's tools cannot save a webhook schedule, a stop time or a profile. Tell the person what to add, and where:

- **Webhook schedules and stop times**: `save_schedule` saves a schedule that starts at set times. The person adds a webhook schedule or a stop time on the Flows page: the ⋯ menu on the card of the flow, then Schedules, then "Add schedule". Tell them the flow, the inputs, the webhook and the stop time to use.
- **Profiles**: `list_profiles` gives the profiles of each computer of the project. The person makes a profile in Settings, under Your agents ("Add profile"). A project has no profiles of its own. A node names a profile by the `device` and `profile` ids that `list_profiles` gives, not by its name.

<!-- Generated from flowAuthoringGuide() in packages/flows. Do not edit below this line. -->

# Writing Night Shift flows

A flow is a directed graph of nodes and edges. Night Shift keeps it in the project, under its name. A run starts at `start`, runs one node (a step), and follows the edge for the outcome that step ended with. A run ends when no edge leaves on that outcome. A flow is a function: it takes `inputs` and returns `outputs`. Write version 9. The model never changes the graph at run time.

## The file

`{ version: 9, description?, inputs, outputs, variables?, start, nodes, edges, sections?, policy? }`

- `inputs`: `{ name, type: "text" | "number" | "boolean" | "choice" | "json", label?, description?, default?, required?, options? }`. The start dialog shows a field per type. `choice` needs `options` (a list of text) and gives the picked text. A default is text: `"45"`, `"true"`, one of the options, or JSON text. Use `boolean` for yes/no, `number` for counts and minutes, `choice` for a fixed list. A `json` input takes a path: `{{item.title}}`.
- `outputs`: `{ name, value, description?, type?, schema? }`. `value` is a template, rendered when the flow ends. `type` and `schema` as on a variable tell callers its shape.
- `variables`: `{ name, type, initial?, schema?, description?, keep? }`, `type` one of `text`, `number`, `boolean`, `json`.
- `policy`: optional. `maxSteps` caps the steps of a run. `budgetUsd` stops the run when its known cost, at API prices, passes it. `maxTurns` and `idleMinutes` (default 15) limit each Agent step. A node may set its own. The stop time ends no running step. Only its own `timeoutMinutes` ends a long Command.
- `sections`: frames in the editor only, see below.

Names (node ids, inputs, variables): lowercase letters, digits and `_`, starting with a letter, at most 40 characters. Node ids and inputs share one namespace. Do not use `run`, `vars`, `previous`, `current`, `cascade`. Outcomes and option names: lowercase letters, digits and `-`. Do not use `error`, `stopped`, `interrupted`, `waiting`: those are the engine's.

## Nodes

The node types: `agent`, `command`, `decision`, `call`, `value`, `wait`, `tool`, `end`, `join`, `lease`, `service`, `since-last-run`, `convert`, `web-request`. Every node has `id`, `type`, `position: { x, y }`, and optional `label` (shown in the editor), `timeoutMinutes` and `set` (variable writes). Lay the nodes out left to right, about 300 apart on x, and put a loop's way back below the main line.

### agent

An agent session. `prompt` (template) or `skill` (runs `/<skill> <prompt>`). Name a `profile`, or set `harness` (claude-code, opencode, codex, grok-build, copilot, gemini, cursor, pi, or `acp:<slug>`), `model` and `permissionMode` (default, acceptEdits, auto, bypassPermissions, plan) yourself. A profile is better: it names one computer, and the step runs there.

Optional:

- `fallbacks`: profiles as `{ device, profile }`, first one first, that take the step when the profile's computer cannot. Without them the step waits for that computer.
- `effort`, `idleMinutes`, `maxTurns`, `connections`.
- `session`: `fresh`, or `resume` to continue its last session on a later visit.
- `clis`: programs it may run, for example `gh`.
- `knowledge`: the project's knowledge folder. Unset gives it when it has files, `false` never, a list of its folders such as `["books", "learnings/accepted"]` gives a copy of those only, search included.
- `output`: a JSON Schema for an object. The agent must report `data` that matches it.
- `outcomes`: its own outcomes, each `{ name, description }`. They replace the default ones.
- `ask: "person"`: an agent that needs input asks a person in a Gate and takes no edge. "answer" sends the person's note to the same session, "stop" ends the step `fail`. Do not draw a `needs-input` edge then, and do not build that loop with a Gate yourself.

To score the run, the agent reports `data` with `scores`, as a Command writes them.

Outcomes: `pass`, `fail`, `needs-input` unless it lists its own. Outputs: `outcome`, `output`, `summary`, `data`, `note`, `visit`, `session_id`.

`{"id":"scout","type":"agent","position":{"x":0,"y":0},"profile":{"device":"8c1e4f2a-6b0d-4a7e-9f3c-2d5b7e9a1c4f","profile":"worker"},"prompt":"Find news on {{topic}}. Already reported: {{vars.seen}}","output":{"type":"object","properties":{"links":{"type":"array","items":{"type":"string"}}}}}`

### command

A shell command in the project. Output is the log.

- Data: to hand on data, it writes JSON to the file named by `$NS_OUTPUT`, which becomes `data`: `echo '{"count": 3}' > "$NS_OUTPUT"`. `stdout: "json"` reads the JSON printed on stdout instead, when `$NS_OUTPUT` stays empty. `output` is an optional JSON Schema for `data`.
- Outcome: data with an `outcome` that names one of its exits ends the step on that exit, whatever the exit code. Else the exit code picks the outcome. `exits` lists `{ name, code }`. An exit with `"code": "data"` is picked by the data only. One exit without `code` catches every other code and goes last. Without `exits`: `pass` on 0, `fail` on any other code.
- Scores: data with `scores` (names to numbers of 0 or more, `{"scores": {"replicated": 1}}`) scores the run, and Flow health shows each name.
- Environment: named `secrets` reach the command as environment variables. `$NS_KNOWLEDGE` is the project's knowledge folder: a sync writes markdown there. The run keeps files in `$NS_ARTIFACTS`: `cp shot.png "$NS_ARTIFACTS/"`.
- Templates: a template value reaches the shell as an environment variable, never as shell text, so quote it: `echo "{{build.summary}}"`. Use double quotes or a heredoc without quotes (`<<EOF`). Single quotes and a quoted heredoc (`<<'EOF'`) stop the shell from filling in the value: the command gets the variable's name.
- CLI tools: call a CLI tool with a login (`signsIn` in list_tools) by its name to run its program signed in: `acli-work jira`, not `acli jira`.

Outcomes: its exits (`pass`, `fail` without `exits`). Outputs: `outcome`, `exit_code`, `log_tail`, `data`, `visit`.

`{"id":"check","type":"command","position":{"x":0,"y":0},"command":"bun test","exits":[{"name":"pass","code":0},{"name":"fail","description":"Any other exit code."}]}`

### decision

Picks one of its `options` (each `{ name, description }`). The option is the outcome. `by`: `person`, `rule`, `model`.

- `person` is a Gate: `prompt` is the question, and the run waits for the answer. Give it a `title`: one line, at most 80 characters, the heading in the inbox. Lists go in the prompt. A Gate may have `deadline: { at: "07:00", choose: "keep" }` (or `minutes` instead of `at`, counted from when it opens): when nobody answered by then, it takes the option `choose`. A Gate takes a brief too (see Briefs).
- `rule` is a Branch: each option but the last has `when`, a JSONata rule. The first that holds wins. The last option has no rule and is the default.
- `model`: a small model reads `prompt` and picks. It reads `profile`, or `decider` (typesafe, openrouter, openai, ollaya, ollama, openjev, compatible) and `model`, all optional.

Outcomes: its options. Outputs: `outcome`, `note`, `visit`.

`{"id":"approve","type":"decision","position":{"x":0,"y":0},"by":"person","prompt":"Send the offer to {{lead}}?","options":[{"name":"yes"},{"name":"no"}]}`

### call

Shown as Subflow. Runs another flow of the project (`flow`, its name), or a kit (`kit:github/publish-draft-pr`, see Kits), with `inputs` bound to templates. With `each`, it runs the flow once per element of a list: `source` is `{ kind: "json", value }` or `{ kind: "command", command }` (prints a JSON array); the element goes to the input named by `as`. A parameter sweep is one Command that loops, not one element per set. Without `each` its outputs are the called flow's outputs too. A called flow that ends at an End node ends the Subflow `pass` (`done`, `nothing-to-do`) or `fail` (`failed`); `ended` holds the End's status, `end_message` its message and `end_report` its report. With `device` (a computer's id, as `list_profiles` gives it), its steps run on that computer wherever the run runs.

Outcomes: `pass`, `fail`, `stopped`; with `each`: `done`, `halted`, `stopped`. Outputs: `outcome`, `ended`, `end_message`, `end_report`, `visit`; with `each`: `outcome`, `done_count`, `failed_count`, `blocked_count`, `waiting_count`, `summary`, `results`, `visit`.

`{"id":"each_task","type":"call","position":{"x":0,"y":0},"flow":"build-task","inputs":{"check":"bun test"},"each":{"source":{"kind":"json","value":"{{plan.data.tasks}}"},"as":"item"}}`

### value

Makes `data` that matches `output` (a JSON Schema for an object). `by: "rule"` with `expression` (JSONata over the run's values), `by: "model"` with `prompt` and optionally a `profile` or a `decider` that can make a value (openrouter, openai, ollama, compatible), or `by: "person"` (an Ask, see Asks) with `prompt` as the question. Use it to compute or reshape a value, often with `set`. Data with `scores` scores the run, as on a Command.

Outcomes: `pass`, `fail`. Outputs: `outcome`, `data`, `note`, `visit`.

`{"id":"small","type":"value","position":{"x":0,"y":0},"by":"rule","output":{"type":"object","properties":{"tasks":{"type":"array"}}},"expression":"{ \"tasks\": plan.data.tasks[size = \"small\"] }"}`

### wait

Waits, then ends `done`. `until` is one of `duration`, `time`, `command`, `signal`, `any`, `url`:

- `{ kind: "duration", minutes }`.
- `{ kind: "time", at: "07:00" }`.
- `{ kind: "command", command, everyMinutes }`: until it exits 0.
- `{ kind: "signal", name, key? }`.
- `{ kind: "any", signal: { name, key? }, command: { command, everyMinutes } }`: whichever ends it first.
- `{ kind: "url", url, everyMinutes, headers? }`: until it answers 2xx, with the body as `data`.

`timeoutMinutes` ends it `timeout`.

A signal comes from a person on the run page, or from a webhook schedule of the project: then `data` holds the webhook (`{{wait_ci.data.body.check_suite.conclusion}}`). With `key` (a template, for example `{{pr}}`), only a webhook whose signal key is that text wakes it.

`outcomes` (each `{ name, when? }`, each with an edge) are more ways out than `done`. The command picks one: it writes `{ "outcome": "red" }` to `$NS_OUTPUT` and exits 0. An unlisted outcome or another exit code polls again. A signal picks the first outcome whose `when` (JSONata over `event`) holds. A webhook that matches no rule does not wake it. A URL picks by `when` over `data`.

Outcomes: `done`, `timeout`. Outputs: `outcome`, `waited_minutes`, `log_tail`, `data`, `visit`.

`{"id":"cool_down","type":"wait","position":{"x":0,"y":0},"until":{"kind":"duration","minutes":10}}`

### tool

Calls one tool of a connection (an MCP server of this computer), with no model. `connection`, `tool`, and `arguments` (a template per argument). `data` is the structured result, and `output` its optional JSON Schema.

Outcomes: `pass`, `fail`. Outputs: `outcome`, `data`, `text`, `visit`.

`{"id":"ticket","type":"tool","position":{"x":0,"y":0},"connection":"jira","tool":"getIssue","arguments":{"key":"{{issue}}"}}`

### end

Ends the run on purpose. `status`: `done`, `nothing-to-do`, `failed`. `message` (template) is one line for a person: the runs list and the notification show it. `report: { kind: "text", text }` (template, Markdown) is what the run produced, up to 64 KB: the run page, the flow's card and Home show it. `report: { kind: "file", path }` reads a text file the run wrote instead (`path`: template, relative to the folder the run works in). `nothing-to-do` is for a run that found no work: it is not a failure. `failed` fails the run on purpose. No edge leaves an End node.

Outcomes: none, the run ends here. Outputs: `outcome`, `message`, `report`, `visit`.

`{"id":"no_work","type":"end","position":{"x":0,"y":0},"status":"nothing-to-do","message":"Nothing new about {{topic}}"}`

### join

Where parallel branches meet. `wait`: `all` (default), or `first` (stops the other branches). `data` holds each branch's `data` by the node it came from: `{{reviewed.data.security}}`.

Outcomes: `done`. Outputs: `outcome`, `data`, `visit`.

`{"id":"reviewed","type":"join","position":{"x":0,"y":0},"wait":"all"}`

### lease

Lets one run of the Space at a time do the steps after it, also across computers. `name` is a template: `branch:{{pr.data.head}}`, `account:{{account}}`. Night Shift lets go of the lease when the run ends, however it ends. `waitMinutes`: how long it waits for a busy lease (unset: 0). `ttlMinutes` (default 30): how long it outlives a computer that is gone. `scope: { section: <id> }` lets go when the run leaves that Section, which holds the node. Draw a `busy` edge, for example to an End with `nothing-to-do`: without one, `busy` fails the run.

Outcomes: `held`, `busy`. Outputs: `outcome`, `name`, `holder`, `holder_title`, `waited_minutes`, `visit`.

`{"id":"own_branch","type":"lease","position":{"x":0,"y":0},"name":"branch:{{pr.data.head}}","waitMinutes":30}`

### service

Starts a process that keeps running while the steps after it work: a Docker Compose stack, a dev server. `start` runs in the background in the project. `ready` is a `command` (exit 0) or a `url` (answers 2xx), tried every `everySeconds` (default 2) up to `timeoutMinutes` (default 5). A ready command can write JSON to `$NS_OUTPUT`, read later as `{{stack.data.url}}`. `{{stack.log_tail}}` gives the last lines of its log. Night Shift stops it when the run ends, however it ends: with `stop` when it has one (`docker compose down`), else by ending its processes. `scope: { section: <id> }` stops it when the run leaves that Section, which holds the node. Every step in its scope runs on its computer. A service on a fixed port goes after a Lease on that port. `secrets` as on a Command. Without a `failed` edge, a service that does not get ready fails the run.

Outcomes: `ready`, `failed`. Outputs: `outcome`, `data`, `log_tail`, `visit`.

`{"id":"stack","type":"service","position":{"x":0,"y":0},"start":"docker compose up -d","ready":{"url":"http://127.0.0.1:8080/health","timeoutMinutes":5},"stop":"docker compose down"}`

### since-last-run

Remembers what it saw, so a later run gets only what is new. `items` (list template) and `key` (path in each item; unset: the item), optional `compare` (the paths that count). Or `value` (template) and optional `when` (JSONata over `previous` and `current`). `scope` (template) splits the memory. `firstRun: "same"`: nothing is new on the first run. `data`: `new`, `changed`, `same_count`, `first_run`.

Outcomes: `new`, `changed`, `same`. Outputs: `outcome`, `data`, `visit`.

`{"id":"fresh","type":"since-last-run","position":{"x":0,"y":0},"items":"{{feed.data.items}}","key":"link"}`

### convert

Converts `value` (a template) `from` a format `to` another, with no model: `csv`→`json`, `json`→`csv`, `yaml`→`json`, `json`→`yaml`, `xml`→`json`, `json`→`xml`, `feed`→`json`, `markdown-table`→`json`, `json`→`markdown-table`, `html`→`text`. JSON comes out as `data`, text as `text`. A feed (RSS or Atom) gives `{ title, link, items }`, each item with `id`, `title`, `link`, `summary`, `content`, `published`, `updated`, `authors`, `categories`.

Outcomes: `pass`, `fail`. Outputs: `outcome`, `data`, `text`, `note`, `visit`.

`{"id":"news","type":"convert","position":{"x":0,"y":0},"from":"feed","to":"json","value":"{{fetch.body}}"}`

### web-request

One HTTP request, with no shell. `url`, or `urlSecret`: a secret that holds the URL. `method` (default GET), `query`, `headers`, `body` (`{ kind: "json", value }`, `text` or `form`). `${NAME}` in its own text reads a secret. `pass` on 2xx, else `fail`. It waits out 429 and 5xx. `output` types `body`.

Outcomes: `pass`, `fail`. Outputs: `outcome`, `status`, `headers`, `body`, `visit`.

`{"id":"fetch","type":"web-request","position":{"x":0,"y":0},"url":"https://api.example.com/items","query":{"q":"{{topic}}"},"headers":{"Authorization":"Bearer ${API_TOKEN}"}}`

## Edges, outcomes and loops

An edge is `{ id, from, outcome, to, max? }`. It leaves `from` when its step ends with `outcome`. Each outcome a node can end with needs an edge, else the run ends there: on `fail` or `needs-input` that ends it as failed. To end the run on purpose, lead the edge to an End node: it says why the run ended (`nothing-to-do`, `failed`) in one line.

Every loop needs at least one edge with `max`: how often a run may take that edge. A Gate in a loop needs one too. Put `max` on the edge that goes back (`check-fail-fix`, max 3). When every edge for an outcome reached its max, the run fails there. Several edges with `max` may leave on one outcome: the run takes the first, in file order, that has not reached its max, and one last edge without `max` is the way on after them (fix three times, then ask a person). Every node must be reachable from `start`.

## Cascades

Climb from a cheap try to a strong one with a `cascade`, not with a loop of nodes. An Agent, a Decision or a Value by a model, and a Subflow (without `each`) take one: a list of tiers, cheap first. A try that does not hold tries again in its tier, up to `tries` (default 1), then the next tier. The cascade replaces the node's `profile`, `decider` and `model`. Every tier has an optional `label`.

- Agent tier: `profile` (or `harness`, `model`), `session: "resume"` to go on with the try before. The node's `check` (a command) runs after each try: a try holds when the agent ends `pass` and the check exits 0. The next try gets the failure in its prompt.
- Decision tier: `profile` and `minConfidence` (0 to 1). `ollama` and `compatible` give no probability: last model tier only.
- Value tier: `profile` and `accept`, JSONata over `data`.
- Subflow tier: `flow` and `inputs`.
- The last tier can be `{ "person": true, "deadline"? }`: a Gate. On a Value it is an Ask that starts with the best answer of the models; its deadline `choose` is `accept` (that answer) or `fail`. The person tier takes the brief fields too (see Briefs); without them the inbox shows what each tier picked, and recommends the surest pick.

`{{cascade.tier}}`, `{{cascade.try}}` and `{{cascade.previous.summary}}` read in the node's own templates. Later nodes read `tier` and `tries` (a Decision also `confidence`). A Decision with a cascade and no person tier can end `fail`.

## Asks

A Value with `by: "person"` is an Ask: a form in the Needs-you inbox, drawn from `output`. It takes a `title` too. A string is a text field, an `enum` a choice, an array of `enum` a choice of several, a boolean a switch, a number a number field. Each `description` is the hint under its field. The answer must match the schema, and it is the step's `data`. A Gate stays the router: put a Decision by a rule after an Ask to route on its data, or a Subflow with `each` to work on each chosen item.

- `choices: { from, field }`: `from` is a template that renders a list of `{ name, label, description?, attachments? }`, such as `{{designer.data.variants}}`. The names become the `enum` of the output field `field`: a string field is one choice, an array of strings a choice of several.
- `attachments`: `[{ path | url, label? }]`. A `path` is a file in the run's copy of the project: Night Shift keeps it with the run, so the web and the phone show it. A `url` is a link. A choice's `attachments` take the same shape.
- `deadline: { at | minutes }` and `default`: the data the Ask takes when nobody answers. The default must match the schema.

The phone answers a form of text, choices, switches and numbers. Any other field opens the form on the web.

## Briefs

A Gate, a person tier and an Ask take a brief. Every field is optional and takes templates. A model fills what you leave empty, unless `fillBrief: false`.

- `urgency`: `now` (work is blocked), `today` (the run waits) or `later`, or a template like `{{triage.data.urgency}}`. Set it on every Gate.
- `situation`: why a person must decide, one or two sentences.
- `background`: what is done or checked. A `- ` line is one item. End one with ` (source: build)`.
- `recommend: { option, reason? }` (a Decision only) and `impact` on each option: what picking it does. When an earlier step knows them, read it: `{ option: "{{review.data.verdict}}" }`.

## Parallel branches

Two or more edges without `max` on one outcome are a fan-out: each starts a branch, and all run at once. The branches share no node and all end at one `join` node, never at an `end`. No fan-out inside a branch: use a called flow. Branches share one copy of the project: give all but one `permissionMode: "plan"`. While one branch waits for a person or a Wait, the others pause.

## Templates

Prompts, commands, arguments, input bindings, outputs and variable values are templates: `{{name}}` or `{{name.path}}`.

- `{{task}}`: an input, by its name (a `json` input takes a path).
- `{{check.log_tail}}`: an output field of a node, by its id. A node that has not run yet gives "". `data` and `results` take a path: `{{plan.data.tasks.0.title}}`.
- `{{vars.failures}}`: a variable.
- `{{run.branch}}`: a field of the run: `branch`, `base_branch`, `index`, `worktree`, `base_ref`, `flow`, `due_at`.

A template that is only one reference keeps its JSON value (an array stays an array). The validator checks every reference: read only inputs, variables, run fields and output fields that exist. A path that an `output` schema lacks is a warning.

Rules (a Decision's `when`, a Value's `expression`, a write's `expression`) are JSONata over the same values, without braces: `check.exit_code = 0 and vars.tries < 3`. Inside a filter, a name reads a key of each item: write `tasks[p > $$.vars.limit]`.

## Prompts

A prompt is all its reader gets.

- An Agent starts new on each step: it sees its prompt and the project, nothing of the flow or the other steps. Hand it what it needs with references.
- Say what to make, what it is for and what done looks like. Give the reason of a limit: "Do not commit: a person looks at the change first." An agent that knows the reason gets the cases you did not name right too.
- Nobody watches a run. Say what the agent does when it is not sure: decide and say so, or end on an outcome that has an edge.
- Night Shift adds how to report. Say only when each outcome fits and what goes in each field of `data`.
- A model (Decision, Value) has no tools and no project: ask for one thing, and give it every value as a reference.
- A person (Gate, Ask) often reads on a phone: lead with the question.

## Variables

A variable is a named, typed value the flow keeps while it runs. Declare it in `variables`. `initial` is a template over the inputs and `run` only. Read it as `{{vars.name}}`. A node changes it with `set`, a list of `{ variable, value | expression, on? }`: exactly one of `value` (a template) or `expression` (JSONata), and `on` lists the outcomes that write (unset: every outcome). Writes apply in order when the step ends. The node's own id reads the step that just ended. Each flow, each Subflow and each element of a Subflow with `each` has its own variables. A value that does not fit the type ends the step with an error.

`"keep": "project"` keeps a variable between runs: memory for the next run, such as the issues a flow skipped. A run starts from the value the last write of this flow left in this project, else from `initial`. Each write saves it. A Subflow keeps its own, by its flow name. A kept value that no longer fits the type starts from `initial`. Check for duplicates with JSONata over the list: `item.number in vars.skipped`.

## Schedules and webhooks

A schedule starts a flow at set times (`cron`) or when a webhook arrives (`webhook: { secret: "${NAME}", when? }`, `when` a JSONata rule over `event`). A webhook schedule's `inputs` are templates over the event: `{{event.body.pull_request.number}}`, `{{event.headers.x-github-event}}`. It can also send a signal to the project's runs (`signal: { name, key? }`, `key` JSONata over `event`): a Wait on that name wakes, with the event as its `data`. Wait for CI with a signal and a `timeoutMinutes`, or with `any` and a command as a backup, not with a command alone: the kits `kit:github/wait-for-checks` and `kit:github/watch-pr` do it.

A cron time missed while Night Shift was off still starts up to `lateMinutes` late (default 15, at most 10080): only the latest, once. Later, it is skipped with a notification. `{{run.due_at}}` and `$NS_DUE_AT` hold when the run was due (ISO 8601 UTC): use them, not the clock, for the day a run works on.

## Kits

A kit is a flow that ships with Night Shift: Commands on `git`, `gh`, `acli` or `curl`, or Web requests. A Subflow runs one by name (`"flow": "kit:github/publish-draft-pr"`) and reads its outputs (`{{publish.url}}`). Kits end at End nodes: `ended` and `end_message` say how. Prefer a kit to writing the same commands. Inputs with * are required. The `kit:jira` kits take that CLI tool as `tool`. `kit:message/send` posts to the URL in the secret that `webhook` names. `kit:email/send` reads the secrets `EMAIL_SMTP_URL`, `EMAIL_SMTP_USER` and `EMAIL_SMTP_PASSWORD`. The add-node dialog lists each kit under its family.

Do:

- `kit:email/send` (to*, subject*, body*, from): Sends a plain text email over SMTP.
- `kit:feeds/read` (url*, first_run) → items, title: Reads an RSS, Atom or JSON feed and gives the items that are new since the last run.
- `kit:github/create-branch` (name*, from) → branch, created, sha: Switches to a new branch with the name you give.
- `kit:github/finish-pr` (pr*, action, comment) → number, url, state: Marks a pull request ready for review, or closes it.
- `kit:github/publish-draft-pr` (title*, body, base) → number, url, created, branch, base: Pushes the current branch to GitHub and opens a draft pull request for it.
- `kit:jira/assign` (key*, assignee, tool): Assigns a Jira work item to a person, or to you.
- `kit:jira/move` (key*, status*, tool): Moves a Jira work item to another status, for example In Progress.
- `kit:knowledge/agent` (what*, folder) → files: An agent fetches what you describe with its own tools, as markdown.
- `kit:knowledge/confluence` (site*, email*, pages*, folder) → files: Copies Confluence pages into the project's knowledge as markdown, one file each.
- `kit:knowledge/files` (from*, folder) → files: Copies files of the project into its knowledge, also files that git ignores, such as private notes.
- `kit:knowledge/folder` (path*, patterns, folder) → files: Copies a folder of this computer into the project's knowledge, such as notes outside the project.
- `kit:knowledge/git` (repo*, branch, paths, folder) → files: Copies the folders or files you choose of a git repository into the project's knowledge.
- `kit:knowledge/github-wiki` (repo*, folder) → files: Copies the wiki of a GitHub repository into the project's knowledge, and takes the newest pages on each later sync.
- `kit:knowledge/jira` (keys*, tool, folder) → files: Copies Jira work items into the project's knowledge as markdown, one file each.
- `kit:knowledge/web` (urls*, follow, scope, limit, depth, folder) → files: Copies web pages into the project's knowledge as markdown.
- `kit:message/send` (message*, webhook, format, field): Sends a message to the incoming webhook of a chat or another service.

Decide:

- `kit:knowledge/review-learnings` (): Shows what agents proposed to learn about the project, and asks you to keep or delete it.

Hold:

- `kit:github/wait-for-checks` (ref) → state, sha, failed, total: Waits until the checks of a commit on GitHub are done, for at most 3 hours.
- `kit:github/watch-pr` (pr) → state, number, url, failed, review: Waits until a pull request on GitHub is green, red, merged, closed or ejected from the merge queue.

A webhook schedule wakes `wait-for-checks` when CI is done: `signal: { name: "ci-done", key: "event.body.check_suite.head_sha" }`. It wakes `watch-pr` with `signal: { name: "pr-changed", key: "event.body.pull_request.number" }`.

## Profiles

An Agent Profile (the Agent fields `harness`, `model`, `permissionMode`, …) is for Agents, a Model Profile (`decider`, optional `model` and `address`) for a Decision or a Value by a model. `openjev` and `compatible` need a Model Profile with an address: a node never sets one. A profile belongs to one computer. A node names both by id, as `list_profiles` gives them: `"profile": { "device": "<id>", "profile": "<id>" }`. The step runs there, so the node has no `device`. The node's own fields win.

## Sections

`{ id, label, color?, description?, nodes, sections? }`: a box around nodes, for the editor only. `sections` lists the ids of the Sections inside it. A node is in one Section at most: the lowest one that holds it. A Section is inside one other at most. Colours: `gray`, `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `violet`, `pink`. Outcome colours: `red`, `orange`, `amber`, `yellow`, `lime`, `green`, `teal`, `cyan`, `sky`, `blue`, `indigo`, `violet`, `pink`, `gray`.

Group a flow of more than about six nodes into Sections, one per phase of the work a person knows: "Pick the work", "Fix and check", "Review", "Ship". Put a node you add in the Section of its phase.

- All nodes of a Section, also those of the Sections inside, form one connected part. Every edge from outside goes to one node: its entry. A loop and its way back stay in one Section.
- A node that several Sections lead to, such as a shared End, stays outside them. Or give each Section its own End.
- Three to eight nodes per Section. Put Sections inside a Section only when it would hold more.
- `label`: two or three words. `description`: one sentence on what the phase does. Give Sections next to each other different colours.
- The box sits around its nodes' positions. Keep the nodes of a Section together, left to right, and the Sections one after the other, so the boxes do not overlap.
- `check_flow` warns when a Section breaks these rules: fix each warning.

## Checklist

- `version` is 9, `start` names a node, every edge connects known nodes on an outcome its source can end with.
- Every Agent node has a profile, or a harness, model and permission mode. Use only profiles, connections, CLI tools and flows that exist: look them up, do not invent names or ids.
- Every loop has an edge with `max`.
- A flow of more than about six nodes has Sections, one per phase, without warnings.
- Prefer a Command node to an Agent node when a shell command can do the job: it is fast, free and repeatable.
- Choices climb rule → model → person. Use a Decision by `rule` when a rule can decide, else by `model` with a person as the last cascade tier. Use a Gate only as a fallback (low confidence, the ladder ran out) or to approve an act that cannot be undone (send, publish, pay, merge).

## Example: build, test, fix, ask

```json
{
 "version": 9,
 "description": "Builds a task, runs the tests, fixes failures, then asks.",
 "inputs": [
  {
   "name": "task",
   "type": "text",
   "required": true
  }
 ],
 "outputs": [
  {
   "name": "summary",
   "value": "{{vars.summary}}"
  }
 ],
 "variables": [
  {
   "name": "failures",
   "type": "json",
   "initial": "[]"
  },
  {
   "name": "summary",
   "type": "text"
  }
 ],
 "start": "build",
 "nodes": [
  {
   "id": "build",
   "type": "agent",
   "position": {
    "x": 0,
    "y": 0
   },
   "profile": {
    "device": "8c1e4f2a-6b0d-4a7e-9f3c-2d5b7e9a1c4f",
    "profile": "worker"
   },
   "prompt": "Implement {{task}}. Report what you changed.",
   "set": [
    {
     "variable": "summary",
     "value": "{{build.summary}}"
    }
   ]
  },
  {
   "id": "check",
   "type": "command",
   "position": {
    "x": 300,
    "y": 0
   },
   "command": "bun test",
   "set": [
    {
     "variable": "failures",
     "on": [
      "fail"
     ],
     "expression": "$append(vars.failures, check.log_tail)"
    }
   ]
  },
  {
   "id": "fix",
   "type": "agent",
   "position": {
    "x": 300,
    "y": 200
   },
   "profile": {
    "device": "8c1e4f2a-6b0d-4a7e-9f3c-2d5b7e9a1c4f",
    "profile": "worker"
   },
   "prompt": "The tests fail:\n{{check.log_tail}}\nEarlier failures: {{vars.failures}}\nFix the code, not the tests.",
   "set": [
    {
     "variable": "summary",
     "value": "{{fix.summary}}"
    }
   ]
  },
  {
   "id": "approve",
   "type": "decision",
   "position": {
    "x": 600,
    "y": 0
   },
   "by": "person",
   "prompt": "The tests pass for {{task}}. Open a pull request?",
   "options": [
    {
     "name": "open",
     "description": "Open the pull request."
    },
    {
     "name": "stop",
     "description": "Keep the branch, do nothing."
    }
   ]
  },
  {
   "id": "open_pr",
   "type": "command",
   "position": {
    "x": 900,
    "y": 0
   },
   "command": "gh pr create --fill --body \"{{vars.summary}}\""
  }
 ],
 "edges": [
  {
   "id": "build-pass-check",
   "from": "build",
   "outcome": "pass",
   "to": "check"
  },
  {
   "id": "check-pass-approve",
   "from": "check",
   "outcome": "pass",
   "to": "approve"
  },
  {
   "id": "check-fail-fix",
   "from": "check",
   "outcome": "fail",
   "to": "fix",
   "max": 3
  },
  {
   "id": "fix-pass-check",
   "from": "fix",
   "outcome": "pass",
   "to": "check"
  },
  {
   "id": "approve-open-open_pr",
   "from": "approve",
   "outcome": "open",
   "to": "open_pr"
  }
 ]
}
```

## Example: find sources, then summarize each

This one calls the flow `summarize-source`, which takes an input `item`.

```json
{
 "version": 9,
 "description": "Finds sources on a topic, then summarizes each one.",
 "inputs": [
  {
   "name": "topic",
   "type": "text",
   "required": true
  }
 ],
 "outputs": [],
 "start": "find",
 "nodes": [
  {
   "id": "find",
   "type": "agent",
   "position": {
    "x": 0,
    "y": 0
   },
   "profile": {
    "device": "8c1e4f2a-6b0d-4a7e-9f3c-2d5b7e9a1c4f",
    "profile": "researcher"
   },
   "prompt": "Find recent sources on {{topic}}. Change no files.",
   "outcomes": [
    {
     "name": "found",
     "description": "The sources are ready."
    },
    {
     "name": "unclear",
     "description": "The topic needs more detail."
    }
   ],
   "output": {
    "type": "object",
    "required": [
     "sources"
    ],
    "properties": {
     "sources": {
      "type": "array",
      "items": {
       "type": "object",
       "required": [
        "id",
        "title",
        "url"
       ],
       "properties": {
        "id": {
         "type": "string"
        },
        "title": {
         "type": "string"
        },
        "url": {
         "type": "string"
        }
       }
      }
     }
    }
   }
  },
  {
   "id": "read_all",
   "type": "call",
   "position": {
    "x": 300,
    "y": 0
   },
   "flow": "summarize-source",
   "inputs": {},
   "each": {
    "source": {
     "kind": "json",
     "value": "{{find.data.sources}}"
    },
    "as": "item"
   }
  },
  {
   "id": "all_read",
   "type": "decision",
   "position": {
    "x": 600,
    "y": 0
   },
   "by": "rule",
   "prompt": "Did every source finish?",
   "options": [
    {
     "name": "clean",
     "when": "read_all.failed_count = 0"
    },
    {
     "name": "failures"
    }
   ]
  },
  {
   "id": "report",
   "type": "agent",
   "position": {
    "x": 900,
    "y": 0
   },
   "profile": {
    "device": "8c1e4f2a-6b0d-4a7e-9f3c-2d5b7e9a1c4f",
    "profile": "researcher"
   },
   "prompt": "These sources failed:\n{{read_all.summary}}\nWrite a short note on what is missing."
  }
 ],
 "edges": [
  {
   "id": "find-found-read_all",
   "from": "find",
   "outcome": "found",
   "to": "read_all"
  },
  {
   "id": "read_all-done-all_read",
   "from": "read_all",
   "outcome": "done",
   "to": "all_read"
  },
  {
   "id": "all_read-failures-report",
   "from": "all_read",
   "outcome": "failures",
   "to": "report"
  }
 ],
 "sections": [
  {
   "id": "work",
   "label": "Read",
   "color": "blue",
   "nodes": [
    "read_all",
    "all_read"
   ]
  }
 ]
}
```
