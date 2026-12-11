# The run engine on LangGraph

**Status:** implemented (2026-10-16). **Spike:** `docs/research/langgraph-spike.md`.
**Probes:** `docs/research/langgraph-probe.md`. **Thinning (2026-10-17):**
`docs/research/langgraph-thinning.md`.

The run engine (`packages/engine`) runs its control flow and durability on
LangGraph (`@langchain/langgraph`). A run is one LangGraph thread (thread
id = run id). The flow snapshot of the run compiles into a `StateGraph`.
Every flow node is one graph node. After every node, LangGraph checkpoints
the run state in Night Shift's own database.

A run parks in three ways: a usage-limit or network wait, a Wait node's own
wait, and a Gate. A run ends early in three ways: failed, stopped, and needs
a person. All six are LangGraph `interrupt`s. So a resume always lands at
the exact node, at any depth.

The move to LangGraph did **not** change: the `Engine` interface
(`packages/engine/src/wire.ts`), the API, the web app, the event log as the read model,
transcripts on disk, the bus, the scheduler, worktrees, leases, run bundles,
settings, profiles, connections and the harnesses. The existing engine test
suites were the acceptance criteria.

## Layering

The engine is cut into verticals (`docs/steering/STRUCTURE.md`, section 4).
Each folder of `packages/engine/src/` has an `index.ts` barrel. Code outside
a folder imports only its barrel. A vertical imports only the verticals
below it, from the bottom up:

| Vertical | Holds |
| --- | --- |
| `contract/` | What the engine shares with its callers and the Devices: who acts (`Actor`), a change of Members (`MemberChange`), a run start and its schema (`StartRunInput`, `startRunInputSchema`), where a run can be placed (`Placement`, `OwnDevice`, `NodeToPlace`), and the ports a vertical asks of the devices: the Device rows (`DeviceDirectory`), the Hosts (`Relay`) and the Offer rule of a schedule (`OffersPort`). It imports no other vertical. |
| `run-status/` | A run's status and which actions it allows (`runActions`, `whyNot`), with the refusal they share (`RunRefusal`, one named rule each). It imports nothing: the package entry `@nightshift/engine/run-status` gives it to `@nightshift/client` for the apps. |
| `settings/` | This computer's Device document: settings, connections and secrets, CLI tools, Agent Profiles, MCP servers. Its barrel (`index.ts`) is the package entry `@nightshift/engine/settings`: what `devices`, the API and the daemon use of it. |
| `agents/` | The guided setup of an agent CLI on this computer (PD 25): the vendor's installer (`install.ts`), the CLI's own sign-in (`sign-in.ts`), the spawn port (`spawn.ts`) and the PATH fix (`bin-path.ts`). It ends in `settings`: the harness and a profile. Then the setup of a decider (`decider.ts`): Ollama with its small model through `ollama/`, or a TypeSafe key, each with a Model Profile. Its barrel is the package entry `@nightshift/engine/agents`. |
| `log/` | The event payloads and append and parse (`events.ts`). Its sub-verticals: the run state (`state/run-state.ts`: one fold of a run's log, the one place that says what an event means for a run) and its cost arithmetic (`state/cost.ts`), the run log in memory (`run-log/run-log.ts`, which keeps the run state per run and applies each append to it), the run and step rows (`run-row/run-row.ts`), the run history that Replicas exchange (`history/`), the member events (`space-facts/`), and the bus, the transcript files and the transcript event types (`transcript/step-events.ts`). |
| `read/` | The views of the run state (`run-views.ts`), the run trace and the run metrics, the run views (`views.ts`), the read model, the Persons a run names (`people.ts`) and the run bundle. |
| `projects/` | Projects and their Clones, in rings: the shared ports (`keep/`), a person's requests (`catalog/`), what Night Shift and the Host ask (`clones/`), the setup of a project folder (`setup/`) and the copies from GitHub (`copies/`). The Space document that defines them is in `documents/space/`. Its barrel is the package entry `@nightshift/engine/projects`. |
| `git/` | The git port (`git.ts`: every `git` and `xcode-select` process, with its adapter `systemGit`), run worktrees (`createWorktrees(git)`), the branches of ended runs (`run-branches.ts`) and what a step changed in its worktree (`worktree-changes.ts`). |
| `github/` | The `gh` program on this computer (`GitHubCli`): the GitHub sign-in, the repositories and the pull requests, for project copies and Scores. |
| `flows/` | The flows of the projects in their flow documents (`store/`), what a person does with them in a Space (`editing/`, `transfer/`, bound in `wire.ts`), and the flows a run starts from (`domain/run-flows.ts`). |
| `device/` | The execution port (`Device`), this computer (`local.ts`), commands and tool calls. |
| `graph/` | The flow as a graph, below. |
| `scores/` | The pull request scores: what became of the pull request a run opened, written as Scores of that run (`pull-request-scores.ts`, `pull-request-watch.ts`). |
| `schedules/` | The schedules of the projects, as a slice with rings (`docs/steering/STRUCTURE.md`, section 9). The rules are in `domain/`. Each request is one use case in `application/`. The store of the schedules in the flow document and the timer that fires them are in `adapters/`. `wire.ts` builds them (`wireSchedules`). |
| `space-move/` | The Space move: Projects to another Space as one operation. A slice with rings: `moveProjects`, `moveProject` and `forgetSpace`, bound in `wire.ts`. |
| `runs/` | The run path as a slice with rings, one sub-vertical per part: who may see or act on a run (`access/`), what every use case that writes to a run shares (`walk/`), what a person does to a run (`actions/`), the move of a run's walk to another Device and its other end (`move/`), what Night Shift does to a run on its own (`recovery/`), and a run's start (`start/`: here, or handed to the Host that keeps the Space). |
| `gates/` | The questions that wait for a person, as a slice with rings: the answer to a Gate (`answer-gate.ts`, with the lock-screen rule for every door), the open and the answered Gates of a Space, and the Needs-you inbox of a Person across their Spaces. `wire.ts` builds them (`wireGates`). |
| The top of `src/` | The composition root (`wire.ts`: `createEngine`, with a file for each of its blocks, `wire-<what>.ts`. `wire-schedules.ts` also tells the listeners of `Engine` what the schedules tell), the `Engine` it returns (`engine.ts`), what it takes (`engine-options.ts`), the port of the other Devices it walks with (`peers.ts`), and what a person does in one Space (`space-engine.ts` is the interface, `space.ts` the module). The tests that start a whole engine are in `packages/engine/test/engine/`. |

No import points up, `import type` included. `scripts/check-verticals.ts`
fails on a cycle between verticals. `contract/` holds only types and the
schema of a run start. It imports no vertical, so every vertical may name
its types. The engine's interface (`Engine`, `SpaceEngine`, `EngineOptions`)
and the `Peers` port name the types of many verticals. So they sit at the
top of `src/`, outside the verticals, with `createEngine`.

The engine knows no other Device. `Peers` (`packages/engine/src/peers.ts`) is the port of
the other Devices and Hosts. It covers where a step runs (Placement), the
Offer rules, the Host that keeps a Space, and the runs walked elsewhere
(their commands, transcripts and the archive of a moved run).
`@nightshift/devices` implements it (`createPeerEngine`).

`createEngine` calls the factory in `EngineOptions.peers` once. It gives
the peers a `PeerContext`:

- this computer, Projects and their flows, and profiles
- the run history: rows by cursor, the ingest, a run's owners and events,
  and what lands
- the runs walked here: walk files, stamps, take over, and stop
- `logFact` for the Device and Offer facts

It never gives its database, run log or bus. The peers keep their own rows
on their own handle. The engine's own tests walk with `alonePeers`
(`./testing`): a computer without other Devices.

The engine reads the Device rows (`device`, `host_space`) only through
`DeviceDirectory` (`contract/directory.ts`). The directory gives this
computer's Device id and its owner, the names of Devices, and the Spaces a
Host keeps. `@nightshift/devices` implements it (`deviceDirectory`). The
Space documents need it before the engine exists, so the daemon makes it
first. The engine's own tests use `aloneDirectory` (`./testing`).

The engine reads the auth tables (`user`, `member`, `organization`) only
through functions of `@nightshift/auth`. `testing/` holds the test helpers
and fixtures. The database lease and the folder picker are process
concerns. They live in `@nightshift/daemon` (`src/runtime/`).

```
packages/engine/src/
  graph/                   The walk, in sub-verticals. Each has an index.ts
                           barrel. Their imports point one way.
    state/state.ts         RunState (zod): inputs, stopAt, nodes, visits,
                           traversals, loops, pending (a wait with its
                           streak, a parked step, or an open Gate), ended.
                           Also the typed payloads that cross the graph's
                           boundary: Parked (an interrupt), ResumeValue,
                           RunEvent (custom stream chunks).
    checkpoints/checkpointer.ts
                           LibsqlSaver: BaseCheckpointSaver on db.$client.
                           Tables lg_checkpoint and lg_write (drizzle schema in
                           packages/db, migration
                           20261016155422_langgraph_checkpoints). A put
                           keeps only the latest checkpoint of its
                           namespace; pruneThread also drops the
                           namespaces LangGraph never enters again.
    compile/compile.ts     compileFlow(flow, ctx): StateGraph. START →
                           flow.start; every flow node, made by its kind's
                           factory, plus its park node park__<id> and the
                           auxiliary nodes its kind asks for (a wait node
                           wait__<id>, or the Gate's ask node ask__<id>).
                           One loop over flow.nodes; no node type named.
                           No static edges.
    nodes/node-kinds.ts    The registry (below): NODE_KINDS, one NodeKind
                           descriptor per node type, exported by the
                           kind's module; kindOf(node), kindOfType(type).
                           The NodeKind interface itself is in
                           context/node-kind.ts.
                           Only the runner and run start import it. A
                           graph node asks ctx.kindOf(node).
    route/route.ts         route(): picks the edge with `nextEdge`, logs
                           EdgeTaken and returns `new Command({ update,
                           goto })`; or ends the flow (`endsFlow` of
                           the node type, the endSentence of the kind); or parks
                           (parkCommand). parkNode, the node ids, scopeOf.
    context/context.ts     StepShared (what a step may touch, the same for
                           every run) and StepContext (below, with kindOf:
                           the registry, given by the engine), the
                           template context, stopAtOf.
    context/node-kind.ts   NodeKind (the descriptor a node module gives
                           back, with PLAIN_KIND, the facts most kinds
                           share) and ResumeRules.
    recorders/recorders.ts The transcript recorders of a run's steps.
    step/step-runner.ts    The step runner (below): runStep() owns the step
                           lifecycle every node shares, from the resume
                           point to route(). beginStep (begin-step.ts) is
                           the lower seam for the loop-shaped nodes (Subflow,
                           Subflow with `each`, the Gate). It gives an
                           OpenStep (step-handle.ts: the types of the seam).
                           ready-device.ts makes the step's Device ready.
                           abort.ts has the end of a step whose signal
                           aborted.
    compile/stand-in.ts    The stand-in of a test run (below): a pinned or
                           skipped node of the run's own flow gives its
                           output through runStep, without its work.
    position/run-position.ts
                           The run position (below): where a run is, as
                           the checkpoint and the log agree. commitVisit
                           (the one writer of visits), positionOf (the held
                           step, a loop mid-way, the uncommitted step, a
                           step that is done, the next visit), the front of
                           the walk, the re-entry seeds, a stale hold.
    step/resume-point.ts   The one resume point (below): resumePoint()
                           decides how a node re-enters (new, continue,
                           reopen, done) from the run position, per kind
                           rules (RESUME_RULES); rerunEntryOf, sessionOf.
    step/resume-prompt.ts  What the session of a step was told and did not
                           get yet, from the log (resumePrompt).
    runner/reentry.ts      The re-entry planner (below), the daemon side of
                           the same question: planReentry() says what
                           RunResumed records and how the thread moves for a
                           resume, a restart or a rerun, pure; with
                           reentryUpdate.
    step/sleep.ts          The sleep module (below): sleep() plans a wait
                           (the policy's, or a Wait node's own) and persists
                           it; waitNode(nodeId) is the one wait node;
                           pendingWaitOf reads the pending wait (old
                           checkpoints too).
    runner/wake.ts         The daemon side of a sleep: createSleeps(deps)
                           has the timers, wake(runId, how) and
                           restore(runId, events). planWake and recordWake
                           are here too.
    route/interrupt.ts     interruptNode(spec): the one interrupting graph
                           node; the wait, park and ask nodes give it the
                           copy of pending the interrupt carries and what
                           the answer does.
    nodes/agent/agent.ts   agent node: AGENT, with the Agent's requirements
                           (requirements.ts: CLI tools, harness). Its body
                           is runSession (session.ts). report.ts holds its
                           outcomes and its step report.
    nodes/agent/agent-ask.ts
                           the ask node of an Agent that asks a person
                           (`ask`): answer reopens the step with the note,
                           stop ends it `fail`.
    step/gate.ts           openGate: GateOpened, the transcript and the
                           bus, for a Gate and an Agent that asks.
    nodes/do/command.ts    command node: the body runShell; COMMAND.
    nodes/decide/decision.ts
                           decision node: routes on the step; a chooser
                           per `by` gets the option. DECISION, whose
                           facts follow `by`.
    nodes/decide/choosers/ chooser.ts (the Chooser seam and the outputs
                           every chooser shares), person.ts (the Gate: the
                           node opens it, its ask node interrupts),
                           rule.ts (JSONata rules),
                           model.ts (the decider).
    nodes/compose/call.ts  the Subflow node: runs its flow once, or hands
                           over to call-each.ts; CALL, whose facts follow
                           `each`.
    nodes/compose/call-each.ts
                           the per-element loop of a Subflow with `each`
                           (one element per super-step)
    nodes/compose/body.ts  What a Subflow does once and per element: bodyGraph,
                           runBody (a called flow as a subgraph of the node),
                           BodyEnd (how the body ended) and hasStoppedEdge.
    nodes/shape/value.ts   value node, the Decision's twin: routes on the
                           step; a producer per `by` makes the data, which
                           is checked against the output schema. VALUE.
    nodes/shape/producers/ producer.ts (the Producer seam and the ends of a
                           step every producer shares), rule.ts (one
                           JSONata expression), model.ts (the decider's
                           text adapter, `chat()` with the schema; waits
                           like a model Decision).
    nodes/hold/wait.ts     Wait node: works out the wake time (a duration,
                           a time, a command poll, a signal) and asks the
                           sleep module to sleep; a wake ends it done or
                           timeout, or sleeps again. WAIT.
    nodes/do/tool.ts       tool node: one tools/call on a Connection's MCP
                           server through the step's Device
                           (Device.callTool), the Connection resolved as
                           for an Agent node. No wait node: a transport
                           failure is `fail`. TOOL.
    data/each.ts           the pure parts of a Subflow with `each`: list items
                           from a source, item facts, the step's outputs
    data/inputs.ts         a flow's input values, a Subflow's bindings, outputs
    data/output-schema.ts  the output schema check (ajv)
    policy/policy.ts       the run policy's wait plan (planWait), pure
    nodes/agent/consume.ts reads a harness stream, gives up after a grace
    runner/open-work.ts    Open work that is cut short (below): openWork
                           (what a stop, a missed deadline or a daemon
                           death ends), closingEvents (the pure list of
                           SessionEnded, StepEnded and RunEnded events,
                           inside out, with each kind's cutShortOutputs)
                           and closeOpenWork (appends them, tells the bus).
    runner/thread.ts       One Run's Thread: openThread() builds the one
                           StepContext from StepShared and the run's own,
                           the fenced log and checkpoint saver, and
                           compiles the flow; driveGraph() is the one
                           stream loop (root interrupts only, no recursion
                           limit); endingOf() says what RunEnded a drive's
                           outcome asks for; inputOf() builds the LangGraph
                           input of a start, continue, resume or jump.
    runner/runner.ts       Per-run driver behind one entry: take(runId,
                           intent) is a Turn (start, answer, wake, resume,
                           restart, rerun, stop, overdue) and hold(runId,
                           fn) a Turn that drives nothing. It owns the
                           per-run queue, the slots, the run cap and its
                           queue, the drive, the wake timers and the
                           overdue sweep; it appends RunResumed (from
                           planReentry) and WaitEnded (recordWake) before a
                           drive, ends open work through closeOpenWork,
                           reacts to how a drive ended, and prunes an ended
                           run's thread to what a re-entry reads (also a
                           run a dead daemon left: the prune Turn of
                           startup recovery). A stop ends every run that
                           is going, also one that no drive holds.
                           runner.ts composes three files:
    runner/run-slots.ts    The runner's state per run, the Turn queue, the
                           slots and the run cap.
    runner/drive.ts        The drive of a run's thread, how it ended, the
                           take of a run from its drive, the end of open
                           work and the re-entry (reenter).
    runner/turns.ts        One phase per intent, and turnFor, which reads
                           the row and the log before the phase.
    runner/answer-plan.ts  planAnswer (pure): where an answer to a Gate
                           goes. The answer Turn reads the thread and the
                           log, and does what the plan says.
  testing/graph.ts         The one set of graph test helpers: node builders
                           (agent(), command(), edge(), flowOf()), startRun()
                           for a run row with its log and its Thread (opened
                           as the runner opens it, on the sqlite saver), and
                           drive(), which runs the runner's stream loop and
                           collects the root's interrupts and custom events.
  wire.ts                  The composition root: createEngine makes the
                           runner, recovery, run start, the read model, the
                           scheduler, the peers (EngineOptions.peers) and
                           the run actions, each behind a small seam that takes its
                           dependencies (db, log, runner, bus, settings,
                           clock), and wires them. It holds no logic. Each
                           block has a file beside it (wire-peers.ts,
                           wire-projects.ts, wire-flows.ts, wire-holds.ts,
                           wire-runner.ts,
                           wire-access.ts, wire-walk.ts, wire-recovery.ts,
                           wire-views.ts, wire-start.ts, wire-schedules.ts,
                           wire-move.ts, wire-gates.ts, wire-actions.ts,
                           wire-cleanup.ts).
                           engine.ts holds the Engine interface and the thin
                           object behind it.
  space.ts                 createSpaces(deps): the SpaceEngine of one
                           Space. Each method waits for the engine and
                           hands over to the module that owns the action.
  runs/actions/            The run actions, one use case each: stop,
                           resume, restart a step, run again, send a
                           Signal, release a lease, useful, take over.
                           actOnRun(actor, { spaceId, runId, action })
                           hands an action to the use case of its kind.
                           Each opens the run for the actor (access),
                           refuses by the run's one rule (run-status/,
                           RunRefusal), and takes the action as a Turn of
                           the runner (take, or hold for a stop after the
                           step), or hands it to the Walker as a Command
                           (the Walkers port of runs/walk): a stop, an
                           answer, a signal and a move travel, the rest
                           only the Walker takes.
  gates/                   The answer to a Gate (answerGate), as actOnRun
                           takes it, and the inbox.
  runs/move/               The move of a run's walk to another of the
                           Person's Devices (moveRun, as actOnRun takes
                           it): the walk state goes to the archive and
                           WalkerMoved is logged, in a Turn. The Devices
                           a move may go to (listMoveTargets). The other
                           end (arriveRun): the new Walker takes the
                           Checkpoint and the transcripts from the
                           archive and logs WalkerArrived.
  runs/start/              Run start. The plan loads and validates the
                           flow and its called flows and resolves profiles.
                           The start asks every requirement in REQUIREMENTS
                           (graph/fit/fit.ts: the shared connections check,
                           then each kind's own from its descriptor: CLI
                           tools defined and installed, harnesses, the
                           decider) whether each Device has what its nodes
                           need. startRunHere is the start's Turn: with the
                           slot held, it creates the worktree, writes the
                           run row and RunStarted in one batch, appends
                           WorktreeCreated, and the runner drives.
  placement/               Placement: the run plan (planNodes, over
                           PlacementPort). The one fit check (graph/fit/)
                           and the walk's reader of the plan
                           (graph/step-placement/, createPlacement) are
                           machinery of the walk: the Device of a step now,
                           a Device by id, and the move of a step whose
                           Device is offline to a backup (ADR 17), with
                           StepMoved and the run's warning.
  runs/recovery/            Startup recovery and what Night Shift does to a
                           run on its own. recoverRuns (a dead daemon's open
                           sessions, steps and runs become interrupted
                           through closeOpenWork, as a stop ends them, and
                           a run that ends so is pruned; sleeping runs get
                           their timers back through runner.restore; after
                           a grace period the daemon resumes the rest
                           unless resumeBlock says why not, queued on
                           a full run cap). The runs that slept for a
                           lease or for a Device that is back look again
                           (wakeSleepingRuns).
  read/run-summary/        A run's summary from its row and its log:
                           runFacts, toSummary, the flow snapshot parsers.
                           Pure.
  runs/views/              What people see of a run, as the actor may see
                           it: one use case per read (listRuns, readRun,
                           readStep, readStepTranscript, watchRun and
                           more), each opens the run first. The adapter
                           over the database and the run log
                           (adapters/out/drizzle-run-views.ts) reads the
                           rows. run-pages.ts makes each page (the run
                           page, a step, the Gates), run-watch.ts follows a
                           run. Reads only.
  log/events/              Unchanged payloads. log/run-log/append.ts appends
                           and parses an event.
  read/run-views.ts        The derivations for the read model and the walk.
                           Derivations only the old walk used are deleted.
```

## Rules

1. **One thread per run, one compiled graph per run.** The runner compiles
   from the run's flow snapshot and its called flows (`run.flowJson`,
   `calledFlowsJson`). It caches the compiled graph by run id.
2. **Only a finished run reaches END.** `failed`, `stopped` and
   `needs-input`-without-edge park the thread. The node appends its
   `StepEnded` and returns `goto: park__<nodeId>`. The park node calls
   `interrupt({ kind: "parked", ... })`. The runner appends `RunEnded`
   when it sees that interrupt. When a step of the node failed the run,
   `RunEnded.node` names the node. A resume is `Command({ resume })` and
   re-enters the node. So "resume at the last step's node, inside a
   Subflow with `each` at the same item" comes free at any depth.
3. **The event log is written exactly as before.** Same payloads, same
   order: `StepStarted`, `SessionStarted`, `HarnessSessionAssigned`,
   `SessionEnded`, `StepEnded`, `EdgeTaken`, `GateOpened`, `WaitStarted`,
   `WaitEnded`, `FlowCalled`, `ItemsRead`, `ItemStarted`, `ItemBlocked`,
   `ItemEnded`, `RunResumed`, `RunEnded`. The same holds for the `step`
   and `agent_session` rows and the transcript files. The API, the
   derivations in `read/` and the web app work unchanged.
4. **Code before `interrupt()` re-runs on resume.** Only the wait, park
   and ask nodes interrupt. Nothing before their `interrupt()` call has
   side effects. All other work happens in the step node, which runs once
   per visit. A node's writes before an `interrupt()` never commit. So
   one node commits a fact that must survive the park, and the next node
   interrupts (the Gate's open and ask nodes).
5. **Mid-step facts come from the event log on re-entry.** A node's state
   update commits when the node returns. After a daemon death, the Agent
   node re-runs from the last checkpoint. It finds its step id in
   `state.pending` (or the open step of that node in the log). It
   continues the harness session the log assigned
   (`HarnessSessionAssigned`). The walk reads from the checkpoint what the
   checkpoint holds for sure:
   - the inputs
   - the stop time (`stopAt`, cleared by a resume's `Command` update)
   - node outputs (also the session an Agent node with `session: "resume"`
     continues, and a finished body's outputs)
   - a waiting step's streak (`pending.streak`)
   - an open Gate (`pending.kind === "gate"`)
   - the wait a wake ends (the interrupt)

   The log is the read model for people and the crash-recovery source.
6. **Scopes.** A Subflow body is a subgraph. The node invokes it with the
   config passed through, so the body checkpoints under the node's
   namespace. The scope `{ parentStepId, itemId }` travels in
   `config.configurable.scope`. Body nodes stamp it on their events.
7. **Stop.** The runner holds an `AbortController` per running run. Nodes
   pass its signal to harnesses and commands. An aborted step ends
   `stopped` and parks. On a stop while parked (wait or Gate), the runner
   appends `StepEnded stopped` and `RunEnded stopped`. The thread stays at
   its interrupt.

   A stop with `when: "after-step"` appends `StopAfterStepRequested`.
   Every step node checks it on entry before `StepStarted`, together with
   `stopAt` and the step cap. It parks `stopped` with the same reasons as
   before.

   The stop time is the state's. The start input sets `stopAt`, and a
   resume past it writes it null. A body reads its caller's stop time
   through `configurable.stopAt`. Every invoke sets it, because a resume's
   update reaches the root namespace only. `runBody` puts the stop time of
   its caller in `configurable.stopAt` on every invoke. So a stop time
   that a resume cleared at the root reaches a body that resumes from its
   own checkpoint. The root reads its own state. No graph has a stop time
   while it wraps the run up after a `stopped` edge.
8. **Waits.** One module owns every wait (`graph/step/sleep.ts`, below).
   1. A body that hits a usage limit or loses the network returns a wait
      request.
   2. The step runner gives it to `sleep()`. `sleep()` plans the wait
      with `planWait`, from the streak the pending wait carries
      (`pending.streak`: how many waits for this reason, and when the
      first started).
   3. `sleep()` appends `WaitStarted`, records the transcript `wait`
      entry and parks at `wait__<nodeId>`.
   4. The wait node interrupts `{ kind: "wait", until, reason }`.
   5. The drive that parks sets the run's one timer from the log
      (`sleeps.restore`, `nextTimer`): the first of its sleeps and its
      Gates' deadlines. At startup, recovery sets the same timer through
      `runner.restore`.
   6. A wake is a Turn (`runner.take(runId, { kind: "wake", ... })`):
      `WaitEnded`, the transcript `wake`, then
      `Command({ resume: { kind: "wake", early } })`.
   7. The Agent node re-enters with `pending` and continues the session.

   A Wait node sleeps the same way with its own `until`
   (`graph/nodes/hold/wait.ts`, below). Its body returns `{ kind: "sleep" }`
   with the time and its deadline. Its five kinds are `WaitReason`s next to
   the policy's two. A wait with no time (a signal with no timeout) has
   `until: null` and no timer. A signal is
   `Command({ resume: { kind: "signal", name } })`, through the same wake
   Turn (`act` with `kind: "signal"`). A signal Wait with rules on its
   outcomes logs them in `WaitStarted.signalRules`: a webhook that matches
   no rule wakes no run (`runs/recovery/domain/signal-match.ts`, PD 8).
   A Lease node that waits for a busy lease sleeps the same way, with the reason `lease` and the
   lease in `WaitStarted.lease`. It asks again every minute, and a lease
   that goes on this Replica wakes it at once
   (`runs/recovery/application/wake-sleeping-runs.ts`, ADR 7).
9. **Resume mapping** (`act` with `kind: "resume"`). The engine appends
   `RunResumed` before each of these:
   - Stopped or failed: the thread is parked, so
     `resume: { kind: "resume" }`.
   - Interrupted (the daemon died): the last checkpoint is before the
     node, so `invoke(null)` re-runs it (rule 5).
   - Sleeping: wake early.
   - Stopped while at a Gate: `resume: { kind: "reopen" }`, and the Gate
     asks again. It loops on `interrupt()` until it gets a choice.
10. **Finish.** When the root stream ends with `state.ended.status ===
    "finished"`, the runner prunes the thread to its latest checkpoint
    (`Thread.prune`: the body namespaces go). Then it appends `RunEnded
    finished` with the reason the old walk used (`Ended at node "x" with
    "y".` for a non-`pass` chosen end). The prune comes first. So a
    person who resumes once the log says the run ended finds no drive that
    holds it.

    Since 2026-10-25 every end prunes, and so does a run that parks at a
    wait or a Gate. A failed, stopped or parked run keeps its latest root
    checkpoint and the namespaces of the tasks that are not done. So a
    body inside a Subflow that parked, waits or was cut short continues in
    its own namespace. At every put, the saver keeps only the latest
    checkpoint of each namespace and drops the namespaces below an older
    one. An interrupted run (the daemon died) prunes when its next drive
    ends.

    The history was the walk's bookkeeping, and the event log is the
    record. A resume of a finished run re-enters on the final state:
    `Command({ goto, update: { ended: null, pending: null } })`, with the
    last step's visit taken back. So its node reopens the step (rule 9).
11. **Durability** is `"sync"`: the checkpoint is written before the next
    node starts. Subgraphs inherit it through the config `runBody` passes
    on. They also inherit the drive's `recursionLimit`
    (`Number.MAX_SAFE_INTEGER`). Every node visit, park, wait and Subflow
    element is one super-step. `beginStep` enforces the walk's own step
    cap from the log, not the graph.
12. **Recovery at startup** keeps the facts of `recoverInterruptedWork`:
    - Open sessions, steps and runs become `interrupted`.
    - Sleeping runs get their timers back. A run gets one timer: the
      first of its sleeps and its Gates' deadlines.
    - Open Gates stay, every one of them, and so do the sleeping steps
      beside them (`parkedSteps`).
    - The daemon resumes interrupted runs itself under the same policy as
      before, now by `invoke(null)`.
    - A resume of the daemon that is refused or fails before `RunResumed`
      ends the run again as `interrupted` (`RunEnded` with `again: true`).
      The reason says why the run did not continue. The run lets go of its
      leases and its services. The fold reads that event as the same end:
      the run keeps what it held, so a later resume takes it again.
    - A run that an earlier stop interrupted does not get its leases
      renewed at the next start. They expire (ADR 7, rule 5).
    - A drive that parked and died before its `RunEnded` parks again
      (`lostPark` in `reentry.ts`): the daemon's resume drives the thread
      with no answer, and that drive writes the end. The failed step does
      not run again. A person's resume still runs it again.

    How the steps end deviates (below: "Recovery ends work as a stop
    does").
13. **A Subflow with `each`** (the For Each node until flow version 4)
    keeps its semantics:
    - sources json, command and files
    - `blockersFirst`/`nextItem` ordering, and blocked items
    - per-item branches on top of the last finished element
      (`branch: "per-item"`), or the shared branch
    - `haltOn` and `maxItems`
    - the list is read again before each element

    One element per super-step: the node runs the element's body and jumps
    back to itself. So the cursor is checkpointed after each element.
    Only the cursor (`{ index }`, the last element that ended) lives in
    `state.loops`. The list, the item states and the results come from the
    log (`ItemsRead`, `ItemStarted`, `ItemEnded`). So the checkpoints
    stay small.
14. **Tests.** `bun test` in `packages/engine` must pass. A test may change
    only where it asserted a mechanism that no longer exists (for example
    a resume point derivation). The PR lists every such change.

## Where the code deviates from the rules as written

Decisions taken during the build, from the code and its comments:

- **A body failure does not park the run** (`graph/nodes/compose/body.ts`). A body
  step that fails inside a Subflow parks the *body's* thread namespace
  (rule 2). But `runBody` swallows that interrupt. The Subflow step ends
  `fail`, or the element ends `ItemEnded failed` and the items that depend
  on it block. The walk continues. The engine never invokes the parked
  namespace again: the next invoke of the node is a new task, thus a new
  namespace. Bodies compile without `checkpointer: true`. A stop, a
  step-cap abort, or a wait or Gate inside the body rethrows the
  interrupt. So those park or pause the run at any depth.
- **Decision and Gate are one node, with the chooser behind a seam**
  (`graph/nodes/decide/decision.ts`). The node routes on its step's end. `node.by`
  sets who gets the option: `choosers/person.ts` (the Gate),
  `choosers/rule.ts` (JSONata rules) or `choosers/model.ts` (the decider).
  Every chooser ends its step with `{ outcome, note, visit }`. The option
  check is one function in `packages/flows` (`optionProblem`). The
  choosers, an answer to a Gate and the decider's `decide` tool share it.
  The inbox, run status `waiting`, `listGates` and an answer key on the
  Gate the step opened (`GateOpened`), not on a node type.
- **A Gate is two graph nodes** (`choosers/person.ts`, `compile.ts`).
  - The node opens the Gate (`StepStarted`, `GateOpened`, the transcript
    `gate-open`). It commits it as `pending: { kind: "gate", stepId,
    nodeId, visit, question, choices }` with a jump to its ask node
    `ask__<id>`. The ask node interrupts with that Gate. So the
    checkpoint knows the Gate is open, not only the log (a node's writes
    before an `interrupt()` never commit).
  - The answer ends the step in the ask node and routes. It goes through a
    quiet `beginStep({ kind: "continue", quiet: true })`, which announces
    no start.
  - `{ kind: "reopen" }` (a resume after a stop at the Gate) clears
    `pending` and jumps back to the node. The node asks again with
    `StepStarted` (visit + 1), `GateOpened` and `gate-open`, as the old
    `closeParked` path did.
  - The resume point's `asked-gate` rule (`RESUME_RULES.gate`) is the
    crash-only path. A daemon can die between `GateOpened` and the
    checkpoint commit. Then the re-run must not open a second Gate.
  - A Gate starts no time budget. It waits as long as it must.
- **A rule Decision is pure** (`choosers/rule.ts`). It opens its step,
  evaluates each option's `when` in order and ends the step in one go.
  It has no session, no cost and no wait node. The node does not continue
  a step the daemon left open. Recovery ends it `interrupted`, and the node
  runs a new visit on the same values. The transcript gets one `rule`
  entry with what each rule gave.
- **A model Decision has a wait node too** (`choosers/model.ts`,
  `wait__<id>`, the sleep module's `waitNode`). A usage limit or a network
  failure of the decider is a wait request, as for the Agent node. The
  sleep module plans it and parks at the wait node. A give-up ends the step
  `error`. A parked or interrupted model Decision step starts a new visit:
  it has no session to reopen.
- **A Value node is a Decision with data instead of a label**
  (`graph/nodes/shape/value.ts`, `producers/`). The node routes on its step's
  end. `node.by` picks the producer:
  - `producers/rule.ts` evaluates one JSONata expression (pure, no wait
    node).
  - `producers/model.ts` asks the decider's text adapter (`Decider.value`,
    TanStack AI `chat()` with the output schema). It shares the model
    chooser's entry and wait rules (`RESUME_RULES.model`, `withinGrace`,
    `wait__<id>`).

  Both end the step through one place (`endWithValue`). It checks the data
  against the output schema with ajv (`graph/data/output-schema.ts`). The step
  ends `pass` with the data, or `fail` with why in `note`. A schema that
  does not compile, or no decider, ends `error`. Only a decider with a text
  adapter can make a value (`valueDeciderNameSchema` in flows,
  `DECIDER_ADAPTERS[name].value` in agents). TypeSafe and Ollaya are
  evaluate adapters only.
- **A Wait node is a step that is all wait** (`graph/nodes/hold/wait.ts`,
  2026-10-17). It sleeps through the sleep module as the Agent node does.
  Its pending wait has `session: null`: the step continues nothing.
  - The streak's `since` is when the wait started. The deadline
    `since + timeoutMinutes` and `waited_minutes` count from it. `count`
    is how often it slept.
  - The sleep module cuts the wake time to the deadline the node gives
    it. So the timeout fires as a wake, and the node ends `timeout`.
  - `beginStep` starts no timer for it. The step's log path is set when
    it polls a command.
  - On a wake the step continues, so the entry checks do not run. The
    step runner checks the stop time, as for a new step. Past it, the step
    parks `stopped` with the stop-time reason and the `waited_minutes` the
    node gives it.
  - A `duration` or `time` wake, early or not, ends `done`. A `command`
    wake runs the command again. A `signal` wake that is not the signal (a
    timer at the deadline, a person's "wake now") sleeps on.
  - `done` without an edge is a chosen end, `timeout` a failure. A parked
    or interrupted Wait step starts a new visit, as a Command does.
- **A resume of a thread that ended or never ran re-enters with a
  `Command({ goto, update })`** (`planReentry`, the runner's re-entry
  Turn). A finished run (rule 10) or a run from before this engine has no
  checkpoint at an interrupt. So the engine jumps to the top-level node
  the log points at, instead of `Command({ resume })` (rule 9).
  - A finished run re-enters on its own latest checkpoint, with `ended`
    and `pending` cleared.
  - A thread with no checkpoint gets its seed from the log
    (`reentryUpdate`: `inputs`, `stopAt`, `visits`, `nodes`,
    `traversals`). So `uncommittedStep` and templates work.

  Either way, one step stays uncommitted: the last top-level step the walk
  did not move on from (`reenteredNode`). The node reopens it as the old
  walk did. An Agent continues its session with the resume prompt.
- **A continued or reopened step never parks at entry** (`beginStep`).
  The entry checks (a stop, stop after step, the stop time, the step cap)
  run for a new visit only. A step that is already in the log enters the
  node body with the aborted signal. It ends `stopped` there, with its
  harness session, so a later resume can reopen it.
- **A step recovery ended after a wake is reopened** (`StepReopened`),
  not continued. This holds for every node with a wait node: the Agent
  node, the model chooser and producer, and the Wait node. So the log
  keeps one open step to end, and the read model shows the step's real
  outcome and cost. This is the resume point's one rule for an existing
  step (below).
- **Recovery ends work as a stop does** (`graph/runner/open-work.ts`, 2026-10-22).
  Rules 3 and 12 kept recovery's own `StepEnded` events: the raw outputs,
  outside in. Now every cut (a stop, a missed deadline, a daemon death)
  appends the events `closingEvents` gives. Two things changed for an
  interrupted step:
  - Its outputs are its kind's (`cutShortOutputs` with `interrupted`). A
    Decision gets `note: ""`, a Subflow `ended: ""`, and a Subflow with
    `each` its item counts, summary and results. So a template or a
    rerun that reads `nodes.<id>.*` finds every field.
  - The steps end from the inside out: a step inside a Subflow before the
    Subflow. No reader depends on the order between steps.

  For this, recovery reads the run's whole log, because its lifecycle
  filter has no item events. It publishes on the bus. A step of a kind
  that the engine does not know reads as a Subflow. A run whose snapshot cannot be read ends its steps
  without their nodes. So no cut throws.
- **The runner publishes `status-changed` on step chunks**
  (`runner.onCustom`). The `step-started` and `step-ended` custom stream
  chunks (`RunEvent`) make the runner publish `{ kind: "status-changed" }`
  on the bus. Transcript entries reach the bus from the recorder already.
- **An answer to a Gate waits for the step to end** (`gates/application/answer-gate.ts`). It
  reserves a slot and resumes the thread with `{ kind: "gate", choice,
  note }`. It returns once the log has the step's `StepEnded`. So the
  run no longer waits when the caller looks again. A full run cap leaves
  the Gate open.
- **The lock-screen rule refuses with a code**
  (`gates/domain/lock-screen.ts`). A Gate takes an answer from the lock
  screen only when its author marked it for the lock screen. The choice must
  also be one of its own. The push that shows the buttons is not proof of
  that. So a changed or forged push cannot answer a Gate that its author did
  not mark. The refusal says `gate-closed` when the Gate is not open or an
  answer is on its way. It says `needs-app` when the answer needs the app.
  The rule runs inside the Turn of the run
  (ADR 52).
- **The deadline of a Gate counts from before the model writes the brief**
  (`graph/nodes/decide/choosers/person.ts`). A model can write the brief,
  and that takes time. The call of the model does not move the deadline. So
  a slow brief leaves the person less time before the deadline.
- **The order of two writes follows the crash between them.** Many actions
  write in two places. The daemon can die between the two writes, and a
  reader can come between them. The order decides what the reader or the
  next daemon finds. A change of one of these orders needs a new answer to
  "what if the daemon dies here".
  - A transcript entry goes to disk first, then on the bus
    (`graph/recorders/recorders.ts`). `watchRun` depends on this order.
  - `GateOpened` goes in the log before the transcript line
    (`graph/step/gate.ts`). The Gate is open, also when the daemon dies
    before the transcript line is written. So a Gate can be open with no
    transcript line, and a reader of the transcript must accept that.
  - `ServiceStarted` goes in the log as soon as the process runs, before the
    probe (`graph/nodes/hold/service.ts`). The engine then stops the
    service, whatever happens next. A service can be in the log and not be
    ready. A resume does not assume that the old process lives.
  - The files of an answer to a Gate are saved before the Turn takes the
    answer (`gates/application/answer-gate.ts`). The session that the answer
    starts has them. An answer that the Turn refuses leaves the files as
    artifacts of the run, which no step reads.
  - The prune of the thread comes before the end of the run is logged
    (`graph/runner/drive.ts`, rule 10). Once the log says that the run
    ended, a person may resume it. The slot frees right after the end.

## The run position (`graph/position/run-position.ts`)

One rule keeps the checkpoint and the event log in agreement. The
checkpoint counts the visits of each node it committed (`visits`). The log
counts every step the node started. When the log counts one more, the
node's latest step did not commit. That step is one of these: a step that
runs, a Gate that is open, the step of a daemon that died, or a step a
re-entry left uncommitted on purpose. One module owns this rule (since
2026-10-25), behind a small interface:

- `commitVisit(node, visit)`: the one writer of `visits`. A node commits
  when its step ended, when its step sleeps, and after each element of a
  Subflow with `each`. A Gate does not commit while it is open.
- `positionOf(state, events, scope)`: where the run is in one scope, for
  one node at a time. `held` (what a wait, a park or a Gate holds),
  `looping`, `latest`, `uncommitted`, `done`, `cursorBehind` and
  `nextVisit` (the visit a new step gets).
- `frontOf`, `latestFront`, `reenteredNode`: the front of the walk in the
  log, its last step, and whether the walk moved on from it.
- `loggedVisits`, `takeBackVisit`: the visits a re-entry seeds, so that
  exactly the step it means stays uncommitted.
- `holdEnded`: a held wait or Gate whose step a stop ended in the log.

The log is at most one super-step ahead of the checkpoint. A crash test
at every write of one flow (`graph/runner/crash.test.ts`) found four places where
the two did not agree. Before each log append, row and checkpoint write,
the test kills the daemon, or a person stops the run. Each place is now a
rule of the run position:

1. **A step that ended before its commit is done.** The daemon died, a
   stop fenced the drive off, or the engine failed between `StepEnded` and
   the commit. The node re-ran the step: an Agent reopened its session, a
   Command ran again, a Gate asked again. Now `Position.done` finds such a
   step: the checkpoint holds it open or never committed it, and it ended
   on its own (not `stopped`, `error` or `interrupted`). The node continues
   from its logged end (`routeDone`). It applies the same update, and takes
   the `EdgeTaken` the log has in the state only. A park on that end reads
   its cause from the log (`StepEnded.guard`, `StepEnded.endReason`), so
   the run ends with the same code. The one exception is the
   last step of a run that finished: a resume reopens it on purpose
   (rule 10).
2. **A task whose writes are saved keeps the thread pending.** LangGraph's
   `next` does not list a task whose writes are saved before its super-step
   was checkpointed. The planner read that thread as ended and jumped.
   LangGraph then refused two writes to `pending` in one step. Now
   `ThreadState` says `pending`, and `invoke(null)` applies the writes and
   continues.
3. **A loop's cursor catches up.** An element of a Subflow with `each`
   ended, and the commit after it never landed. The re-run started the
   next element in the same task. So it ran in the namespace of the ended
   body, which returned at once. Now the node commits the cursor
   first (`cursorBehind`), and the next element gets a super-step of its
   own.
4. **A stale hold lets go.** A stop ended an open Gate or a sleep after
   the node held it, but before the checkpoint saved the hold. The resume
   continued into the ask or wait node. That node waited for an answer
   that no one could give. Now an interrupting node with no answer waiting
   lets a stale hold go (`interruptNode`'s `stale`). A Gate opens its
   visit again for the resume point (`openAgain`). An Agent that asks
   continues its session, and each other Gate asks again in a new visit.
   A sleep parks as stopped.
5. **A step that a resume took up can be done too.** The daemon died, or a
   stop came, after that step ended and before the commit. The checkpoint
   still held the park, so the node ran again. Now the hold says how often
   the step was opened when its node took the park up (`takenUp`). A later
   opening that ended on its own is done. A new visit that followed the
   park replaces the hold. An answered Gate's step that ended on its own is
   done.

The checkpoint is still the walk's, and the log is still the read model
(ADR "The walk reads the checkpoint; the event log is the read model").
The run position is the one place that compares the two.
`graph/position/run-position.test.ts` holds the rule as tables.

## Fan-out and join (`graph/branches/branches.ts`, `graph/nodes/compose/join.ts`)

Built 2026-10-26 (node review, `docs/research/node-review-2026-10.md`
§5.1). The flow file uses plain edges. Two or more edges without a `max`
on one outcome are a fan-out. Every branch ends at the same Join node
(`wait: "all" | "first"`). `@nightshift/flows` reads the shape
(`fanOutsOf`, `branchPlaces`) and checks it (`validate/branches.ts`):

- one Join per fan-out
- branches that share no node, do not fan out again and do not lead back
- no edge into a branch or its Join from outside

**In LangGraph.** The fan-out's `route()` returns one `Command` with every
branch's node in `goto`. So the branches run as tasks of one super-step.
In the super-steps after, each branch moves on in step with the others. A
super-step ends when all its tasks end. So a branch's next step starts
when the steps of the other branches end. A Join runs each time a branch
reaches it. It does nothing until its rule holds. Then it runs one step
that ends `done`, with each branch's `data` keyed by the node it came
from.

**What the state learned.**

1. `pending` uses the node as its key (`Held`, reducer `holds`). Each branch
   keeps its own wait, park or Gate, and `route()` releases only its own
   node. `heldOf` reads an older checkpoint, which holds one `Pending` or
   null.
2. `joins` keeps one round per Join (`JoinRound`). The fan-out opens it.
   Each branch that reaches the Join arrives in it. The Join's route
   closes it. A later round replaces an earlier one. Writes to one round
   merge, so all branches that arrive in one super-step count.
3. A branch that lost a `first` Join goes no further (`outrun`). Its new
   steps do not start, a step that ends routes nowhere, and a step that a
   hold, a resume or a new daemon takes up ends (`endOutrun`).
4. A jump to a Join whose round is closed, or to a node of its branches,
   opens the next round (`reopenRound`). A resume of a run that ended at
   its Join, a run again from a branch or from the Join, a resume of a
   Join that parked, and a restart after a death before `RunEnded` jump
   there. The Join keeps every arrival. A branch keeps the arrivals of the
   other branches. A `first` Join keeps none.
   Without a new round, the Join sees a round that it closed and does
   nothing, and the walk stops without an end. A `first` Join keeps no
   arrival, so it waits for the next arrival. Nothing is written when the
   round is still open.

**`first`.** The winner is a fact of the log: the first `EdgeTaken` into
the Join from a branch, since the round began. The round begins at the
latest edge of the fan-out, or at a run again from a node of its
branches. Every process reads the same winner, also a new daemon after
a restart (`outrun` reads the run state, not the checkpoint).

- A super-step waits for all its tasks. So the Join alone would wait for
  the slowest branch. The branch that reaches a `first` Join aborts the
  steps that run on the other branches (`Races`, in memory, one per
  Thread, `AbortReason` `outrun`). Those steps end `stopped` with
  "Another branch reached the Join first.".
- A step of a branch that lost and that the log has already ends with
  the same words when a hold, a resume or a new daemon takes it up once
  the winner reached the Join (`beginStep`, `endOutrun`). So does each
  open step of its called flows: a Gate in a Subflow closes, and a sleep
  there ends. A step that a new daemon ended `interrupted` stays so. A
  Subflow with `each` starts no next element after its branch lost.
- A held Gate or sleep on such a branch ends at its next hold once the
  winner reached the Join, in the same way. Its Gate closes, and the run
  does not wait for it.
- Two branches can reach the Join in one super-step. The earliest
  `EdgeTaken` wins, and only the later branch lost.
- A race against a Subflow that waits at a Gate is decided only after
  that Gate is answered, unless the other branch reaches the Join in the
  super-step in which the Subflow began to wait. The body interrupts
  again on each hold, so the branch beside it takes no next step (see
  **Interrupts**: "A Subflow whose body waits ends no task").
- A Subflow on such a branch stops the steps of its called flow too. They
  watch the Subflow step's signal, and a step inside a nested Subflow
  aborts with `cut`. The Subflow step ends `stopped` with the same words,
  and the walk continues. A Subflow that runs past its time budget stops
  its called flow the same way and ends `error`.
- A called flow that a cut stopped parks nothing: its node throws
  `CallCut` (`parksNoCut` in `compile.ts`). A park in its checkpoint
  would read as a person's stop when a new daemon takes the Subflow up.
  Without one the Subflow decides again: it ends as outrun, or its called
  flow continues, and a time budget that runs out again ends it `error`.

**Interrupts.** A branch that parks, sleeps or opens a Gate interrupts
its own task. The other tasks of the super-step finish. LangGraph ends a
super-step only when each of its tasks ends, so an interrupt holds back
the branches beside it. The engine does not let it: it resumes each
interrupt that keeps waiting with a **hold** (`ResumeValue` `hold`,
`HOLD`). The thread can sit at several interrupts
(`ThreadState.interrupted.interrupts`).

- `interruptNode` takes a hold, for every wait, park and ask node.
  The node jumps to itself and interrupts again in the next super-step,
  with the same `pending`. Nothing runs before its `interrupt()` (rule 4),
  so a held Gate opens no second time and sends no second push, and a
  held sleep keeps its time. A hold is stored in the checkpoint writes
  like any resume value.
- `driveGraph` holds every interrupt when a drive parks while a task
  beside an interrupt ended in the same super-step (a branch that just
  ended a step, or was answered or woke). It watches the `tasks` and
  `checkpoints` stream of every namespace for that, and the root's
  snapshot for a task a death left saved. It holds again while a round
  moves a branch, so the branches beside an open Gate or a sleep walk on
  until they wait too.
- A resume answers each interrupt by its id (`ThreadEntry.each`,
  `resumeEach`), and holds each one it does not answer. Every parked
  branch resumes, and a Gate asks again. An answer or a wake goes to its
  own step only, and its branch continues at once.
- A Subflow whose body waits ends no task: its body interrupts again. So
  a hold moves the branches inside the body, not the branches beside the
  Subflow. A wake of a sleep beside a Subflow that waits at a Gate would
  write `WaitEnded` and then stall. `planWake` refuses it (`blocked`,
  `heldBack`): a person reads "Answer the Gate in the Subflow beside this
  step first. Then try again.". Such a sleep does not count for the run's
  timer (`nextTimer`), so a deadline or another sleep still fires at its
  time. The sleep's own timer comes once the drive after the answer
  parks.
- A drive that ends with a parked branch ends the run, also when another
  branch waits.
- An answer, a wake or a signal that comes while a drive holds the run
  sets `Walk.yielding`. The drive then parks at its next hold instead of
  holding again. So the Turn waits for the step that runs now on each
  branch, not for the whole branch. The drive keeps its slot for that
  Turn (`hand-over`, slot "handed"), so a full run cap cannot hold it
  back. A Turn that moved nothing (a refusal, a timer too soon) drives on
  in the same Turn (`go-on`), from a thread left with a finished task
  beside its interrupts.
- Such an answer is a fact first: `AnswerQueued` on the Gate's step. The
  caller's check and a second answer are refused at once ("This Gate has
  its answer."). The Gate shows the answer as on its way
  (`answerPending`), and its deadline leaves the Gate to it. `take` gives
  `queued`, and the answer comes as its own Turn at the drive's next
  hold. A new daemon passes it on (`runner.restore`). When the Gate no
  longer takes it (a refusal in its Turn, a stop, a restart that ends the
  step, a `first` Join that another branch won), `RunWarned`
  `answer-dropped` on the step says why: "Your answer did not reach the
  Gate. ...". The Gate that still waits shows it (`answerDropped`).
- `RunResumed` names one Agent step, and the prompt goes to its session.
  One rule picks it from the log (`waitingSession` in `read/`): the step
  that started last of those whose sessions wait. Of two branches that
  failed on their own outcome, only the one that the run's end names waits
  for a prompt. `planReentry` and the run
  page (`RunDetail.resumeStepId`) ask that rule. When no session waits, the
  page has no field, and `resumeRun` refuses a prompt (`takesPrompt`). The other branches continue with
  "Continue where you left off.".

**Crash.** `crash.test.ts` walks a fan-out too, with a crash and a stop
before every write. A fan-out whose commit was lost continues from the
log (`DoneStep.edges`: the `EdgeTaken` of each branch it took, appended
once).

**Not built.**

- A branch that fans out again (a called flow can).
- One copy of the project per branch. Branches share the run's worktree,
  and the checks warn about two Agents that can edit files.
- A Gate answered at once while the other branches run (the "Turn"
  question). The answer waits for the step that runs now on each branch.
- A sleep beside a Subflow that waits at a Gate wakes only after that
  Gate's answer (see "Interrupts").

Two branches may each hold a Gate or an Agent's ask at once, and each
answer goes to its own step. The resume holds the other interrupts, so the
answered branch continues at once. An Agent's ask closes in the log when its
step reopens, in the super-step right after the answer. The thread lists
no interrupt for an answered task (`ThreadState`,
`ThreadSnapshot.answered`). That is left only when the daemon died before
the answer's super-step ended. A second answer then drives the thread on,
the drive holds what waits beside it, and the Agent continues with the first
answer.

An answer to a Gate whose interrupt the thread does not hold (the daemon
died before it was saved) first drives the thread on to that interrupt.
Then the answer goes to its own Gate, not to another branch. While another
Gate is open in the log, the answer goes by the id of its interrupt. So a
Gate whose interrupt is not saved yet cannot take it. When the thread continues
past the Gate without an answer, the person reads "This Gate does not
wait anymore."

`planAnswer` (`graph/runner/answer-plan.ts`, pure) makes these decisions
from the thread's snapshot and the log. It gives one of four plans: refuse
with the words, continue the drive, drive to the Gate's interrupt first, or
resume. After the drive to the interrupt, the Turn asks the plan again.

## The resume point (`graph/step/resume-point.ts`)

One module answers one question for every node: how does the node
re-enter after a park, a wake, a resume or a daemon death? It is a deep
module behind a small interface. `resumePoint(node, state, events, scope,
rules)` returns `{ kind: "new" }`, `{ kind: "continue", step }`,
`{ kind: "reopen", step, prompt }` or `{ kind: "done", step }`.
`entryOf(point)` turns a point other than `done` into the `StepStart` for
`beginStep`. A step that is done begins nothing, and the node routes on it
(`routeDone`). The module appends nothing. It decides, and `beginStep`
writes the log (rule 3). The run position says where the node is.

The rule, in this order:

0. The step the checkpoint holds open or never committed ended on its own
   after the last commit (`Position.done`): `done`. The same for every
   kind.

1. `pending` is this node's wait that ended. The step continues while it
   is open in the log. It is reopened when recovery ended it after the
   wake.
2. `pending` is this node's parked step, and a person resumed. The step is
   taken up when the kind's `parked` rule says so, else a new visit.
3. The node loops over elements (`loops`). Its latest step in this scope
   continues (open) or is reopened (ended).
4. The log has a step of this node in this scope that the checkpoint never
   saw (`Position.uncommitted`, rule 5). The step is taken up when the
   kind's `crashed` rule says so, else a new visit.
5. Else a new visit.

The prompt of a step that is taken up is what its session was told and did
not get yet. One module owns that (`graph/step/resume-prompt.ts`), and it
reads the log only:

- Told: a `RunResumed` that names the step, the `WaitEnded` of a person who
  woke it, and the answer at its Gate. A `StepReopened` carries all of it
  so far. What a person said in two resumes goes as one prompt, in order.
- Got: a session of the step started after it. The harness names its
  session (`HarnessSessionAssigned`) before its first turn. The log cannot
  tell whether a session with no name got its prompt.
- Then a resume of a step at rest goes again (at-least-once). At rest: its
  session ended on its own, because it asked, failed or hit a limit.
- All else goes once (at-most-once): an answer, a wake, and a resume of a
  step that a stop or a crash cut short at work.
- Else "Continue where you left off.".

The prompt and the harness session are set only for a step with a harness
session to continue. So a Subflow or Decision step reopens with
`prompt: null`.

The node kinds differ only in which existing step they take up. That is
all `ResumeRules` lets them say (`RESUME_RULES`):

| Kind | `parked` | `crashed` |
| --- | --- | --- |
| Agent | `with-session`: reopen with the resume prompt | `with-session`: reopen, open or ended (the harness process is gone) |
| Decision or Value by a model | `new` | `new` |
| Subflow once | `new` | `take-up`: continue open, reopen ended |
| Subflow with `each` | `cut-short`: reopen a `stopped`, `error` or `interrupted` step. An exhausted loop starts over. | `take-up`, and `loop` for the cursor |
| Gate | `new` | `asked-gate`: continue only while open with `GateOpened` after its latest opening |
| Wait | `new` | `new` |
| Command, Tool, Decision or Value by a rule (`fresh`) | `new` | `new` |

`graph/step/resume-point.test.ts` holds the rule as a table: one situation,
every kind.

## The re-entry planner (`graph/runner/reentry.ts`)

This is the daemon side of the same question. A person or the daemon asks
a run that is not going to resume, to restart its running step, or to run
again from a node. `planReentry({ flow, events, thread, request, now })`
is pure. It reads the log and the thread's latest checkpoint
(`ThreadSnapshot`) and gives one plan:

- the `RunResumed` payload
- the thread entry (`ThreadEntry`): answer the interrupt, run the pending
  node again, or jump to a node
- whether the leftover task is cleared first

It throws the refusals with a message for the person. It refuses a run that runs,
waits or sleeps, a node that is not a top-level node of the run's flow,
and a step that is not that node's.

The runner's re-entry Turn (`reenter` in `runner/drive.ts`) is the one place
that appends `RunResumed`. With the run's slot held, it plans, appends,
and drives the entry. A thread that cannot move ends the run `failed`
("The run could not start again: ..."). So the log never says a run runs
when no drive holds it.

The planner reads the helpers of the node side:

- `waitingSession` (`read/`): the Agent step whose harness session gets the
  prompt. Without one, `resumeTarget` gives the node.
- `reentryUpdate`: the seed state of a thread with no checkpoint.

The run position says where the run is: `reenteredNode` (the last
top-level step the walk did not move on from), `takeBackVisit` (a finished
run's last visit) and `loggedVisits` (a rerun's visits). One call gives
both the payload and the entry. So the engine promises in `RunResumed`
what the node finds when it re-enters. `graph/runner/reentry.test.ts` holds the
plans as a table. Its promise rows apply each plan and ask the resume
point (`resumePoint`, `rerunEntryOf`) what the node then does.

A re-entry builds the state that the walk needs. The thread does not always
have it: the daemon can die before the first checkpoint, and a harness can
lose its conversation.

- A thread without a checkpoint is entered again with a state from the log
  (`reentryUpdate`). The state has the inputs and the stop time. It has the
  committed visits of every top-level node (`loggedVisits`), the node
  outputs for templates and the edge counts. Without it, every node with a
  step in the log looks uncommitted. A Call later in the flow would then
  open a finished step again, `{{node.output}}` would render empty, and edge
  `max` counts would start over. Bodies get new namespaces and read their
  scope from the log. The last visit of the node that is entered again stays
  uncommitted. A new field of the graph state that a node reads after a
  re-entry must come from the log in the seed too.
- Call each clears `pending` when it returns to itself for the next
  element (`graph/nodes/compose/call-each.ts`). `route()` does the same. A
  resume through the park node set `pending`, and the next entry must not
  read it again.
- A resume of a session that fails before a single turn starts a new session
  (`graph/nodes/agent/session.ts`). The harness has no conversation to
  continue: the session ended before its first turn, or another computer
  keeps it. The new session does not know what the old one said. The prompt
  of the step is what it gets.

## The step runner (`graph/step/step-runner.ts`)

One module runs one visit of every step node: `runStep(ctx, node, state,
config, spec)`. It is a deep module behind a small interface. It is five
files of `graph/step/`: `step-runner.ts`, `begin-step.ts`, `ready-device.ts`,
`abort.ts` and the types of its seam in `step-handle.ts`. The node
gives a `StepSpec`: its resume rules (`RESUME_RULES`), its body, and the
outputs of a step that ends before the body spoke. The runner does the
rest, in this order:

1. The entry: `resumePoint` decides new, continue or reopen.
2. The entry checks, for a new visit only: a stop of the run, a stop after
   the running step, the stop time, the step cap. Each parks the run before
   the step (`beginStep`).
3. The `step` row, `StepStarted` or `StepReopened`, the transcript
   recorder, the step and idle timers.
4. A continued step past the stop time ends `stopped` and parks with the
   stop-time reason. The body does not run.
5. The body, with a `StepHandle`. The runner catches what it throws: the
   step ends `error` with the message.
6. The end. The body returns a `BodyResult`:
   - `end`: `StepEnded` with the outcome, the outputs, the error and the
     cost. Then `route()`.
   - `aborted`: the body saw its signal abort. The runner reads the reason:
     `stopped` for a person's stop, `error` with why for the time budget
     or no activity. The runner keeps the outputs the body had.
   - `wait`: a usage limit or a network failure. The runner calls the sleep
     module's `sleep()` (the one call site) and returns its park at the
     wait node. Else it ends the step `stopped` (the wait would pass the
     stop time) or `error` (the grace is spent).
   - `sleep`: a Wait node's own wait, with its time and deadline. The same
     `sleep()` persists it and parks at the wait node, the step open.

The `StepHandle` holds what a body reads and records: `stepId`, `visit`,
`existing`, `events`, `tctx`, `signal`, `record()`, `touch()` and
`session()`. `session()` records a harness session: the `agent_session`
row, `SessionStarted`, `HarnessSessionAssigned`, `SessionEnded`. No node
module writes a database row. A row and the event that names it are one
write of the drive (`StepContext.write`, `graph/checkpoints/fence.ts`). A stop lands
before both or after both. So it never leaves a `step` or
`agent_session` row without its event.

The node modules keep their body only: `runSession` (Agent), `runShell`
(Command), `callTool` (Tool), `decide` (Decision by a model), `make`
(Value by a model), the rule chooser and producer, and the Wait node's
`startWait` and `continueWait`. The Decision and Value seams stay. A
`Chooser` or `Producer` is a `NodeAction` that runs `runStep` with its
own body.

Three nodes do not fit `runStep`: a Subflow once, a Subflow with `each`,
and the Gate. Their step stays open across a subgraph or an interrupt,
spans many super-steps, or ends in another graph node. They open and close
the step through the lower seam in the same module: `beginStep` and
`OpenStep` (`end()`, `leaveOpen()`, `opened`).

A step that only reads the copy of the run goes to the Device that holds the
copy (`graph/step/begin-step.ts`). A Hand-off would refuse what a step on
another Device did not commit.

The log is written exactly as before (rule 3). `graph/step/step-runner.test.ts`
holds the lifecycle as a table: a new or a continued entry, crossed with
what the run and the body do.

**A limit holds when a part does not answer.** Timers in the process that
runs the step hold the limits of a run. A step has a time budget and an idle
limit. A run has a stop time, a Gate has a deadline and a Wait has a length.
That is the fast path. A process whose timers stop firing, or that dies,
takes the timers along. A harness or a decider can also ignore its abort
signal. So:

- The log keeps the limits of a step (`StepBudget`). The runner can check a
  running step against them at any time (`findOverdue`,
  `graph/runner/deadlines.ts`). The periodic sweep of the daemon does that,
  and so does startup recovery for a step that a dead daemon left open.
- The idle clock of the sweep reads the last entry of the transcript of the
  step. Every harness event resets the idle timer and is a transcript entry
  with its time. That file is on disk already and survives a restart. A log
  event for each activity would add one database write for each harness
  event, for this check alone. So a harness event must stay a transcript
  entry with its time, or the idle clock of the sweep is wrong.
- The read of a harness stream waits for the cleanup of the stream, up to
  `graceMs` after an abort (`graph/nodes/agent/consume.ts`). At cleanup, the
  Device removes the knowledge view of the step and publishes what the step
  wrote. The step ends after that. A harness that does not end in `graceMs`
  is abandoned, and so is its cleanup: a stuck harness cannot hold a stop.
  The knowledge view of that step can then stay.
- A decider is awaited at most `STOP_GRACE_MS` (5 s,
  `graph/context/context.ts`) after an abort. Then the call settles with
  `late()` (`graph/nodes/decide/choosers/model.ts`). A decider that ignores
  its signal cannot hold the run. The Decision chooser and the Value
  producer share this. A stop can leave a harness or a decider that still
  runs, and its late result is dropped.
- The policy of a run is resolved at each use, as `settings()` is. A
  compiled thread can stay in memory for days, while a run is at a Gate or
  asleep. A thread that stays compiled across a change of the settings plans
  its waits and checks the step cap with the current numbers. That holds in
  bodies too. Code that reads the policy once and keeps it breaks this.

### The stand-in of a test run (`graph/compile/stand-in.ts`, PD 27)

A test run pins or skips nodes of the run's own flow
(`RunStarted.test`). `compile.ts` wraps each node of the root graph that
can stand in (`standsIn`: not an End, a Join, a Lease or a Service) with
`withStandIn`. `standsIn` and `standInOutcomes` are in `@nightshift/flows`,
so the editor marks nodes by the same rule. At each visit at the top level, the wrapper reads the run
state. A node that the run names runs `runStep` with
`RESUME_RULES.fresh` and `StepSpec.standIn`. Every other node runs its own
action, and so does every node of a called flow. The lifecycle above then
changes in five places:

1. `beginStep` writes `StepStarted.test` (`pinned` or `skipped`), with no
   `deviceId`, no `rung`, no log path and no time budget. The entry checks
   still run, so a pinned node in a loop stops at the step cap.
2. The runner skips `readyDevice` and `watchChanges`: the step asks no
   Device, makes no worktree and needs no Hand-off.
3. The body gives the pinned outputs with the step's own visit, or the
   skipped outcome with each output field null (`nodeOutputFields`).
4. The end applies the node's `set` writes. It scores nothing, opens no
   pull request and costs nothing.
5. `route()` follows as for any end, so Joins, Sections and fan-outs work.
   A daemon that dies mid stand-in leaves the step `interrupted`, and the
   next visit stands in again.

In a test run, `end()` also drops `kept`, `memory` and `shapes` from every
step's `StepEnded`, and calls no `keepShapes`. The steps still read kept
values and memory. The run plan places no stand-in (`runs/placement/domain/run-plan.ts`),
and run start resolves each pin from the Walker's own log before the plan
(`runs/start/domain/test-run.ts`). The pinned outputs hold at most 4 MiB of JSON
together, because every Replica keeps `RunStarted`. A Device that hands
the start to its Host (`runs/start/application/start-run-on-host.ts`) checks the pins in its own log
first, and sends them as refs on `sync.startTest`. The Host resolves them
again from its own log. A pin whose run did not reach the Host yet says
to try again in a moment.

## The sleep module (`graph/step/sleep.ts`, `graph/runner/wake.ts`)

One module owns a sleep, from the step that asks for it to the step that
continues after it. It is a deep module behind two small interfaces: one
for the graph side, one for the daemon side.

The graph side is `sleep(ctx, node, state, config, step, request)`. The
request is one of two kinds:

- a policy wait (`{ kind: "policy" }`): the reason, the message,
  `resetAt`, the harness session
- a Wait node's own wait (`{ kind: "own" }`): the reason, `until`, the
  deadline, the message, a signal name, its key and its rules

The module:

1. Finds the streak. It takes the pending wait's streak when the step
   continues after a wait for the same reason, else a new one.
2. Plans the wait. A policy wait goes through `planWait` (`graph/policy/policy.ts`,
   pure). The module refuses it when it would pass the stop time
   (`stop-time`) or spend the network grace (`give-up`). An own wait is
   cut to its deadline.
3. Persists it: `WaitStarted`, the transcript `wait` entry, the bus, the
   step left open, and the `Command` that parks at the wait node with
   `pending` and the node's visit.

`waitNode(nodeId)` is the one wait node (`interruptNode`). It interrupts
with the sleep and answers three things (a hold is `interruptNode`'s: the
sleep keeps its time):

- a `wake`: the step continues
- a `signal`: `pending.signal` is set, and the Wait node reads it
- a `resume`: the run was stopped while it slept. The step is parked as
  stopped, and the node reopens or restarts it.

The daemon side is the runner's wake Turn over the three parts of
`graph/runner/wake.ts`:

- `planWake(events, threadState, how, now)` (pure). The log says which
  steps sleep. The thread says only where each task is. So a wake moves
  each task that the log does not hold asleep. Those are the step it wakes, an
  interrupt whose sleep the log ended, and a task whose interrupt was lost
  in a crash. Every other interrupt, a sleeper or a Gate, gets a hold and
  keeps its wait. So the run may sleep or wait at a Gate beside it. A wait
  node with no answer continues when the log ended its sleep (`holdEnded`).
  It says when a timer fired before its time, and when a Gate in a
  Subflow beside the step holds it back (`blocked`). It gives the resume
  value (`{ kind: "wake" }` or `{ kind: "signal" }`).
- `nextTimer(runState)` (pure): the run's one timer, the first of its
  sleeps and its Gates' deadlines, a deadline first on a tie. A sleep that
  a Gate in a Subflow beside it holds back does not count. The timer
  Turn of a run that waits at a Gate (`timerTurn`) asks it what is due: a
  deadline answers its Gate, a sleep wakes.
- `recordWake` appends `WaitEnded` (with the prompt of a person who gave
  one) and the transcript `wake` once the run holds a slot.
- `createSleeps(deps)`, one per runner, holds the timers.
  `schedule(runId, until)` sets one. A timer that fires gives the run to
  the runner's wake Turn. `restore(runId, runState)` sets the timer from
  the log (`nextTimer`): a drive that parks, a timer that fired too soon,
  and a new daemon for each run (the log stays the restart source). `forget(runId)` drops it. The runner calls it
  before `closeOpenWork`.

A full run cap queues a timer's wake in the runner's cap queue, and
refuses a person's.

A wake timer waits at most 2^31 - 1 ms (`graph/runner/wake.ts`), because
`setTimeout` cannot wait longer. A longer wait checks the clock and waits
again.

The pending wait has one shape (`PendingWait`): the step, the visit, the
reason, `until`, the message, the streak, `session` and `signal`.
`session` is what a policy wait continues: the harness session and the
follow-up prompt. It is null for a Wait node. `pendingWaitOf` is the one reader of a pending
wait. Without a `session` a step continues the session in its log. `graph/step/sleep.test.ts`
runs plan, persist, interrupt and wake for both kinds of wait. It covers
the timer, a signal, an early resume, the stop time, a full run cap, and
a new daemon's restore.

The three interrupting graph nodes share one skeleton
(`graph/route/interrupt.ts`, `interruptNode`). It checks that `pending` is this
node's, interrupts with a copy of it, and jumps back on the answer. The
wait node, the park node and the Gate's ask node give it only the copy
the interrupt carries and what the answer does. The interrupt payloads
(`Parked`) did not change.

## What a run holds (`graph/runner/holds.ts`, `log/state/holds.ts`, `leases/`, `services/`)

A run can hold something for a scope: a lease (ADR 7) or a service
(PD 9). The scope is the run, or a Section of the flow the node is in.
The engine, not the flow, lets go of it.

- The log says what a run holds. `LeaseTaken` and `ServiceStarted` (with
  the Section and its nodes) add a `Hold` to `RunState.holds`.
  `LeaseReleased` and `ServiceStopped` take it away, and `RunEnded` moves
  the holds to `RunState.endedHolding`.
- A step that routes out of a Section, or the Call step whose flow took
  the hold, leaves it (`leavingHolds`). `route.ts` logs the release
  (`LeaseReleased` or `ServiceStopped`, why `scope`), then frees the lease
  or stops the service.
- `RunHolds` is the runner's port, with one part per kind
  (`combineHolds`). `ended` runs on every `RunEnded`: `endRun`, a failed
  re-entry and `closeOpenWork`. An `interrupted` run keeps its holds, and
  recovery tells `notContinuing` for a run that does not continue.
  `resuming` runs in `reenter` before `RunResumed`: the run takes back
  what it held at its end and its re-entry node is inside (`holdCovers`),
  or the resume is refused.
- A hold that fails does not keep another hold. Each part of `combineHolds`
  runs, also when another part throws. A lease that cannot be released must
  not keep a service running. The first error is thrown after all parts ran.
  So a new kind of hold must let go without the help of the other kinds.
- The order of the parts in `combineHolds` has a meaning: the lease comes
  before the service. A resume takes the holds again in that order, each
  after the last. A run that cannot take its lease back does not start its
  service either. A part that refuses lets the parts before it go again, and
  the run does not resume.
- The lease keeper (`leases/keeper.ts`) asks this Replica's store for a
  Space it keeps, else the Space's Host through `Relay.leases`. It renews
  the leases of the runs it walks every minute. A new daemon reads them
  from the logs before recovery (`trackHeldLeases`).
- The start order of the engine is fixed (`packages/engine/src/wire.ts`):
  leases tracked, recovery, lease renewal, Space documents, remotes, the
  owner, the resumes. The engine tracks the held leases before recovery, so
  recovery lets go of the leases of the runs that do not continue. It renews
  the other leases at once after recovery, not at the first timer tick. The
  last daemon renewed them up to a minute before it stopped, and a lease
  lasts 2 minutes (ADR 7). So a renewal a minute later can come after a
  lease expired. The renewal comes after recovery so that a run that ended
  interrupted takes back a lease it lost when it continues. The start does
  not wait for a Host that answers late. A Host whose link is not up yet
  gets the renewal when it is (`hostBack`).
- A run hears once that it lost a lease. Two renewals can run at once: the
  one of each minute, and one for a Host whose link comes online. Both can
  learn that the same lease is lost. After the answer of the Host, a renewal
  counts a lease as lost only when this computer still holds it. It forgets
  the lease before it tells the run. A renewal that reports every name of
  the Host's answer, without that check, tells the run twice, and the run
  reacts twice (`leases/keeper.ts`).
- A Host that cannot be reached is not `busy` (`graph/nodes/hold/lease.ts`).
  Nobody knows who holds the lease. The Lease step waits for the Host, also
  past `waitMinutes`. The time limits of the step still hold. This makes
  decision 2 of ADR 7 exact.
- The service keeper (`services/keeper.ts`) starts a service as a long
  `Device.exec` with `pid`, which the step does not wait for. It writes
  its output to `logs/<run>/<step>.service.log` on the Walker. It tries
  the ready check until it passes or the time runs out. `ServiceStarted`
  is logged as soon as the process runs, with the Device, the folder, the
  pid, its start time (`ps -o lstart=`) and the rendered commands
  (`ServiceSpec`). A stop runs the node's `stop`, then ends the process
  group. A service another daemon started is stopped on its Device by its
  pid, only when the start time still matches.
- The stop script of a service another daemon started (`services/keeper.ts`)
  runs under `sh` on the Device. It compares the output of `ps -o lstart=`
  for `NS_SERVICE_PID` with `NS_SERVICE_STARTED`, because after a reboot the
  id can be the id of another process. When they differ, or when no start
  time is known, it does nothing. So this script does not stop a service
  whose start time was never recorded. Else it sends SIGTERM to the process
  group. It waits up to 20 times 0.25 seconds for the group to end, then
  sends SIGKILL.
- `serviceHolds` is the second part of `combineHolds`. A resume starts the
  services again whose scope holds the re-entry node, with the logged
  commands, and waits until they are ready (`ServiceStarted` with
  `again`). A service that does not get ready refuses the resume, and the
  parts before it let go again.
- The step runner gives a later step the live `log_tail` of each running
  service of its scope (`withServiceTails`). Run start refuses a plan that
  places a working step of a service's scope on another Device
  (`runs/start/domain/service-devices.ts`).

## The node-kind descriptor (`graph/nodes/node-kinds.ts`)

One module per node kind says what the engine must know about that kind.
Each node module exports one `NodeKind<N>` next to its factory (`AGENT`,
`COMMAND`, `TOOL`, `DECISION`, `VALUE`, `WAIT`, `CALL`, `LEASE`, `SERVICE`). `NODE_KINDS` lists
them by type. `kindOf(node)` or `kindOfType(type)` gives a caller the
descriptor. The interface is in `context/node-kind.ts`, beside `StepContext`: what
a node factory gets, and what a node module returns. `PLAIN_KIND` holds
the facts most kinds share. A kind spreads it and overrides what differs.

Before the descriptor, a switch spread a kind's facts over the engine.
The Tool node touched 16 files in 4 packages. The Wait node touched
`state.ts`, `route.ts`, `context.ts` and `runner.ts` on top of its own
module. Now the engine asks the descriptor:

| Member | Who asks | What it replaced |
| --- | --- | --- |
| `make` | `compile.ts` | the `switch (node.type)` that picked the factory |
| `aux(node)` | `compile.ts` | the same switch deciding wait and ask nodes, per `by` |
| `resumeRules(node)` | the kind's own factory | the `RESUME_RULES` entry each factory named |
| `endSentence(node, outcome)` | `route()` | `finishedReason` in route.ts |
| `logsCommandOutput(node)` | `beginStep` | the three-kind `logPath` rule |
| `timeBudget(node)` | `beginStep`, `abortEnd` | the Gate and Wait timeout rule, the Agent idle rule |
| `cutShortOutputs(open, node, outcome)` | `closingEvents` (`graph/runner/open-work.ts`) | the `nodeType` ternary of the stop, and recovery's raw outputs |
| `connections(node)` | `graph/fit/fit.ts` `connectionsExist` | the Agent-or-Tool branch |
| `requirements` | `graph/fit/fit.ts` `REQUIREMENTS` | the per-kind requirement functions |

The deletion test picked the members. A fact is on the descriptor only
when it would return in a caller if you deleted the switch there.
Whether an end is a chosen end of the flow (`endsFlow`) and what a
Subflow reports in `ended` (`endedLabel`) hold without a run. So they are
facts of the node type in `@nightshift/flows` (`NodeDefinition`, one per
file in `nodes/`). `route()`, the kept shapes and the Subflow node read
them there, and so does Make subflow. A
fact may depend on `node.by` (Decision, Value) or `node.each` (Subflow).
The chooser and producer seams stay as they are.

These are not on the descriptor, on purpose:

- the zod union in `packages/flows` and the web's `NODE_TYPE` record
  (inherent, outside this package)
- the transcript-event unions in `log/transcript/step-events.ts` (typed data, no
  switch asks them)
- the `WaitReason` enum in `state.ts` (a Wait node's `until` kinds and the
  policy's reasons, not node kinds)
- which flow a Subflow calls (`flows/domain/run-flows.ts`, `open-work.nodesOf`:
  only a Subflow calls one, and both read `node.flow`)
- the first Agent prompt that titles a quick run
- the resume target's "an Agent step with a harness session"

The registry imports the node modules, and no module a node imports
imports the registry. The runner puts `kindOf` on the `StepContext`. So
`compile.ts`, `route.ts`, the step runner and the Subflow node ask
`ctx.kindOf(node)`. The chooser and producer seams have a leaf of their
own (`choosers/chooser.ts`, `producers/producer.ts`). So a chooser does
not import the Decision node that picks it. `graph/` has no import cycle,
and Biome's `noImportCycles` also holds it there.
`graph/nodes/node-kinds.test.ts` holds every fact for every kind as a table.

### How to add a node kind

1. In `packages/flows/src/nodes/<family>/<kind>.ts`, write the node schema, its
   checks and its output fields. Add it to the `flowNodeSchema` union
   (`packages/flows/src/flow/schema/flow.ts`) and to `NODE_DEFINITIONS`
   (`packages/flows/src/flow/node/node.ts`). Add its check to
   `packages/flows/src/validate/nodes.ts`. When the format
   changes for old flows, read ADR 43 first.
2. In `packages/engine/src/graph/nodes/<family>/<kind>.ts`, write the factory and
   the descriptor. The factory is `runStep` with a body, or the lower seam
   `beginStep` for a loop-shaped node. The descriptor is
   `{ ...PLAIN_KIND, type, make, resumeRules, ... }`, and overrides only
   the facts that differ. A new way to re-enter is a new `RESUME_RULES`
   entry in `graph/step/resume-point.ts`.
3. In `packages/engine/src/graph/nodes/node-kinds.ts`, add one entry in
   `NODE_KINDS`. The type of the registry refuses a missing kind.
4. In `packages/engine/src/log/transcript/step-events.ts`, add the kind's transcript
   events, when it records any.
5. In `packages/engine/src/graph/nodes/node-kinds.test.ts`, add the kind's row
   in every table. Add a node test next to the others
   (`<kind>-node.test.ts`), shaped as the next section says.
6. In `apps/web`, add the `NODE_TYPE` record, the inspector form and the
   canvas node.
7. Make sure that nothing else names the kind. From `packages/engine/src`,
   run this command. It must show the kind in its own module only.
   `grep -rn -E 'node\.type ===|nodeType ===|case "<kind>"' --include='*.ts' . | grep -v '\.test\.ts'`

## Test shape

The interface is the test surface. Test a shared rule once, at the module
that owns it. `graph/step/step-runner.test.ts`, `graph/step/sleep.test.ts`,
`graph/step/resume-point.test.ts` and `graph/nodes/node-kinds.test.ts` hold the
shared rules as tables: the entry checks, the stop time, the step cap,
the time budget, an abort, a wait and its wake, and how every kind
re-enters.

A per-kind test (`<kind>-node.test.ts`) covers what only that kind
decides: its outcomes and payloads (the log, the transcript, the state,
the error messages). It also covers one end-to-end path through a wait and
one through a crash re-entry on the compiled graph. So the integration
of body, runner, sleep and resume point stays covered for each kind. A
scenario that re-tests a shared rule goes in that module's table, as a
row, not in a node test.

The public seam keeps its own tests: `engine.test.ts`, `flows-v2.test.ts`
and `call-each.test.ts` go through `createEngine`.

## StepContext (what a node factory gets)

```ts
// What a step may touch on this computer, the same for every run. createEngine makes it once.
type StepShared = {
  log: RunLog;                       // append writes a fact with the rows it implies; events(runId) for lookups
  bus: RunBus;
  recorders: Recorders;              // open(runId, stepId): the step's transcript writer
  placement: StepPlacement;          // where the run's steps run (graph/step-placement/): the Device of a step now, a Device by id, a move
  now(): number; minuteMs: number;
  settings(): RunSettings;
  kindOf(node): NodeKind;            // the registry, given by the engine
  leases: LeaseTaker; services: ServiceRunner;
  artifacts: Pick<ArtifactStore, "answerFiles" | "save">;
  keptValues(flow): Promise<Record<string, JsonValue>>;   // what an earlier run kept
  gitAuthor(personId): Promise<GitAuthor | null>;          // for the worktree a Device adds
  usage?: UsageNotes;
};
// The run's own, added by its Thread (openThread).
type StepContext = StepShared & {
  run: RunRow;                       // id, projectId, worktreePath, branch, baseRef, flow snapshot
  flow: Flow;                        // the flow this graph was compiled from
  flowName: string;                  // {{run.flow}}
  flows: Record<string, Flow>;       // called flows by name
  policy(): ResolvedPolicy;          // resolved at each use, like settings()
  signal(): AbortSignal;             // the run's abort signal; in a called flow, the Subflow step's
  drive(): AbortSignal;              // the drive's signal; a called flow has its caller's
  races: Races;                      // the running steps a `first` Join may abort
};
```

A node factory is `(node, ctx) => (state, config) => Promise<Command>`.
No member is the database or a folder on disk. The log writes the rows an
event implies with the event (`log/run-log/event-rows.ts`): the `step` row of
`StepStarted`, the `agent_session` row of `SessionStarted`, its harness id,
the kept values of `StepEnded`. A body touches a computer only through
`step.device` (`device/types.ts`): sessions, commands, tool calls, the
decider.
