# Flows and nodes: product decisions

This page holds the decisions about what a node can do in a flow, and what a project
gives a flow. PD n was ADR n until 2026-11-30.

## PD 6. A cascade climbs tiers

Decided 2026-10-31.

Flows climbed from a cheap try to a strong one by hand. The `implement-and-check`
starter used four nodes and four edges: an Agent on Sonnet, a check, a rescue Agent on
Opus, and a check of the rescue. Every flow of a client project repeated the shape.

Decision models such as Jev give a calibrated probability with each answer. Night Shift
showed the probability and then ignored it. A small model that is not sure must hand
the question on.

1. **A cascade is a field, not a node.** An Agent, a Decision by model, a Value by
   model and a Call can have a `cascade`. It is a list of tiers. The engine tries the
   first tier. When a try does not hold, the engine tries again in the same tier, up to
   `tries`. Then it goes to the next tier.
2. **The last tier can be a person.** Then the person gets what the tiers did and
   decides. Without a person tier, the step ends `fail` when the last tier does not
   hold.
3. **What a tier is, and when a try holds:**

   | Node | A tier names | A try holds when |
   | --- | --- | --- |
   | Decision by model | a Model Profile and `minConfidence` | the pick has at least that probability |
   | Value by model | a Model Profile and an optional `accept` rule | the data matches the schema and the rule holds |
   | Agent | an Agent Profile, `tries`, `session` | the agent ends `pass` and the node's `check` command exits 0 |
   | Call | a flow or a kit, its inputs, `tries` | the called flow ends `pass` |

4. **The person tier per node.** For a Decision, it is a Gate that shows the pick and
   the probability of each tier. For a Value, it is an Ask ([PD 10](gates.md)), filled
   in with the best answer. For an Agent or a Call, it is a Gate with "try again" and
   "stop". "Try again" gives one more try on the last tier, with the note of the
   person. A person tier can have a deadline, as a Gate can.
5. **The `check` of an Agent.** An Agent with a cascade can have a `check`. It is a
   command in the same copy of the project. It runs after each try that ends `pass`.
   The check is a command, not a model, so the engine decides whether a try holds.
6. **Each try knows the try before it.** `{{cascade.tier}}`, `{{cascade.try}}` and
   `{{cascade.previous}}` are template values. `{{cascade.previous}}` holds the summary
   of the last try, its outcome and the log tail of the check. The next try of an Agent
   gets the previous failure in its prompt without a template. A try in the same tier
   resumes the session when `session` is `resume`. A new tier starts a new session,
   because its harness can differ.
7. **The rest of the node stays.** The cascade replaces the `profile`, `decider` and
   `model` of the node. Outcomes, edges, `ask`, `output` and timeouts work as before.
   Edges with `max` still work, outside the cascade.
8. **A Decision tier without a probability.** A decider that gives no probability
   (`ollama`, `compatible`) can only be the last model tier. Its pick always holds.
9. **The run shows the climb.** Each try is a visit with its tier. The run page shows
   the ladder. The outputs of the step add `tier` (the label of the tier that held),
   `tries` and `confidence`. Budgets and `maxSteps` count every try.
10. **A resumed run continues the climb** at the tier and try where it stopped, not at
    the first tier.

A Section is not a unit of a cascade. To climb over a group of nodes, make the group a
flow and give the Call a cascade.

Consequences:

- `implement-and-check` becomes one Agent with a cascade (Sonnet, then Opus) and a
  check (`bun test`). The starter and the docs change with it.
- A Decision by model gets cheap. A free model on the Host answers what it is sure of.
  Only the rest goes to a stronger model or the inbox.
- The thresholds need tuning. The run record keeps the tier that held and its
  probability. A person reads the history and moves a threshold.
- The engine walks a cascade inside the step. The graph does not change, so the loop
  rules of the validator do not change.

## PD 8. A Wait can end on an outcome

Decided 2026-10-31.

A Wait ended `done` or `timeout`, and a polled command had to exit 0. Most waits ask a
question with more than one answer: checks are green or red, a merge queue merges or
ejects, a deploy succeeds or fails. Flows used a polling Wait, a Command that asked
again, and a Branch. Each signal of the name and key woke a Wait, whatever the event
said. A missed webhook left the Wait asleep until its timeout.

1. **A Wait can list outcomes.** Without `outcomes`, a Wait works as before.
2. **A polled command picks an outcome.** It writes `{ "outcome": "red" }` to
   `$NS_OUTPUT`, as a Command does. An outcome that the Wait lists ends the wait there,
   with the data of the command. With no outcome, or an exit code that is not 0, the
   Wait polls again. Exit 0 without an outcome ends `done`.
3. **A signal picks an outcome by rule.** Each outcome of a signal Wait can have a
   `when` rule (JSONata) over the data of the signal. The first rule that holds ends
   the wait there. A signal that matches no rule does not wake the Wait.
4. **A Wait can wait for the first of several things.** `until` of kind `any` lists a
   signal and a command. An example is a webhook with a polling command every 10
   minutes as a backup. The first one that ends the wait wins.
5. **A kit for pull requests.** `kit:github/watch-pr` waits on the checks, the review
   and the merge queue of one pull request. Its outcomes are `green`, `red`, `merged`,
   `closed` and `ejected`.

A separate Watch node is not necessary: these are a Wait with more than one way out.

Consequences:

- A Wait on CI is one node with a webhook and a polling backup.
- `kit:github/wait-for-checks` stays, for flows that only need "green".
- The validator checks that each listed outcome has an edge, as for other nodes.

## PD 9. A service lives for its scope

Decided 2026-10-31.

Some steps need a process that keeps running while other steps work. Examples are a
Docker Compose stack, a dev server, a local cluster, a preview deploy and a local model
server. Flows started one with a Command that ends with `&`, and stopped it with a last
Command. When a step failed or a person stopped the run, the last Command never ran.
The stack stayed up, held its ports and filled the disk. The next run then failed on
the ports.

1. **A Service node starts a process and leaves it running.** `start` is a command that
   runs in the background in the copy of the project of the run.
2. **It is ready when its probe says so.** `ready` is a command or a URL, tried every
   `everySeconds` up to `timeoutMinutes`. Outcomes: `ready` and `failed`. A `ready`
   command can write data to `$NS_OUTPUT`, for example the URL and the port. Later
   steps read it as `{{stack.data.url}}`.
3. **It lives for its scope.** The scope is the run (the default) or a named Section.
   When the run leaves the scope, the engine stops the service. It uses the `stop`
   command when the node has one. Else it ends the process group.
4. **The engine always stops it.** On done, failed, stopped, a failed step, and a
   daemon restart. The daemon records each running service. After a restart it stops
   the services of runs that do not continue.
5. **A resumed run starts it again.** A run that resumes inside the scope runs `start`
   and `ready` again. It does not assume that the old process still lives.
6. **The log stays readable.** The run page shows the log of the service.
   `{{stack.log_tail}}` gives later steps the last lines, for example to explain a
   failed test.
7. **One Device.** A service runs on the Device of its step. Every step in its scope
   must run on the same Device. The validator gives an error when a step in the scope
   is placed elsewhere.

A service with a fixed port goes inside a Lease
([ADR 7](../adr/0007-a-lease-keeps-one-run-at-a-time.md)) on that port.

Consequences:

- A flow that tests against a local stack is a Lease, a Service and the tests. A person
  cleans nothing by hand.
- A kit per project can start its stack, for example an `acme/stack-up` flow. The flow
  of the kit holds the commands, and the engine holds the life cycle.
- A Service is not a deploy tool. A process that must outlive the run belongs to a
  deploy, not to a flow.

## PD 22. A project folder is optional

Decided 2026-11-11. Built, 2026-11-12, in wave 1, lane A
([the record](../research/any-domain-2026-11.md), Q7, Q9, Q10, Q27).
[ADR 2](../adr/0002-flows-are-night-shift-data.md) stays: a flow belongs to one project.

A project was a git repository, known by its remote. Its folder on a Device is a Clone.
Every run assumed that folder:

- Run start (`packages/engine/src/runs/start/`) made a worktree and a branch in the
  Clone before the first step, for every flow. On an offline Device, the first step
  that needs the worktree made it.
- Runs started only in a folder at the top of a git repository with a first commit.
  Add project checked this and offered "Set up git".
- The run plan refused a Device without a Clone of the project.
- Every schedule runs on the Host
  ([ADR 15](../adr/0015-a-schedule-always-runs-on-the-host.md)). A Host copies only
  projects with a GitHub remote. Thus a flow on a schedule needed a GitHub remote.
- A flow cannot exist without a project (ADR 2), and every run row names its project.
- Each node type says what its step needs of a Device (`works()`). An Agent, a Command,
  a Service and a Wait by command work in the worktree of the run. A Tool, and a
  Decision or Value by a model, need only the Device. A Gate, a rule and a timer need
  no computer. Run start did not read this.

Night Shift now serves any domain. A flow for research, monitoring or outreach often
has no repository. The person had to make one, and a GitHub remote too for a schedule.
On 2026-11-11 the owner chose "flows without a project", and then the refined form
C-prime.

1. **A project is a container.** It holds flows, schedules, knowledge, secrets and
   runs. Its folder is optional. Add project gets a choice without a folder.
2. **A bound folder is always git.** When a person adds a folder that is not a git
   repository, Night Shift sets git up for it. The UI does not show git: "Night Shift
   keeps the history of this folder".
3. **A run with a folder works as before.** It gets its own copy of the project: a
   worktree and a branch from a base ref.
4. **A run without a folder gets its own empty folder.** Night Shift makes it in its
   data folder. The steps that work in a folder (an Agent, a Command, a Service, a Wait
   by command) work there.
5. **The files in that folder are the files of the run.** The run page shows them.
   Night Shift removes the folder a set number of days after the run ends.
6. **Memory between runs is kept variables and knowledge.** The next run does not see
   the run folder of the last one. A flow keeps what it needs in a kept variable or in
   the knowledge of the project.
7. **A project without a folder needs no copy.** Any Device of the Space can take its
   steps, the Host too. Its schedules run on the Host without a GitHub remote.

Rejected:

- **Keep git as the substrate, with new words (Q7, option A).** No engine change. But
  every flow still needs a repository, and a flow on a schedule a GitHub remote.
- **Flows without a project (Q7, option C).** A flow stands alone. But a project also
  holds schedules, knowledge, secrets and runs, and ADR 2 gives each flow one project.
  C-prime keeps the container and makes only the folder optional.

Consequences:

- A run without a folder has no worktree, branch or base ref. The run columns
  `worktree_path`, `branch` and `base_ref` stay empty. They take an empty value
  already, for a run that waits for its offline Device.
- Run start makes a worktree only for a project with a folder.
- "Start from" and Changed files show only for a project with a folder. The Branches
  page is gone since [PD 28](runs.md).
- A Host no longer refuses a schedule of a project without a folder. For a project with
  a folder, ADR 15 decision 3 stays: a Host without its copy refuses the start.
- In [ADR 17](../adr/0017-a-run-takes-the-first-device-that-can.md) decision 3, every
  Device "has the project" when the project has no folder.
- The cleanup of run copies keeps a copy with uncommitted work. A run folder has no
  git, so its removal takes its files too. Lane A sets the number of days.
- A run folder has no git, so no Hand-off carries it to another Device. Lane A decides
  what a step on a second Device of the same run sees.
- A project with a folder keeps its own copy per run, its branches and the Hand-off
  through the remote.
