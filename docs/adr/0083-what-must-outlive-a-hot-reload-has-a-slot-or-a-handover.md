# 83. What must outlive a hot reload has a slot or a handover

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The dev daemon runs under `bun --hot`. On each reload, `bun --hot` evaluates every
module again, in the same process, and keeps `globalThis`. `createDaemon` and
`startDevices` run again on each reload.

Some pieces must have one owner in a process: the database client, the lease, a synced
document, the scheduler. A Device's link, a pairing code and a session must outlive the
reload. Without a rule, each reload makes a second owner or loses state in memory.

Two saves in a row reload twice, and the two starts overlap. If both take over the same
runtime, the one that sets its `release` first is never released. Its Links then pull
from the Host beside the Links of the next runtime, and its engine takes the rows first.

## Decision

The daemon:

1. **Each piece that must have one owner has a slot on `globalThis`.** The daemon names
   each slot and its lifecycle once (`hotSlots`). Every daemon names its slots again, so
   the stop of the newest daemon knows them all.
2. **A kept slot stays as it is.** It is made on the first start of the process. The
   kept pieces are:
   - the database client, one for each database, so a reload opens no second client and
     leaves none behind. The lease and the Device and Space documents write through it.
   - the lease (`nightshiftLease`)
   - the synced documents, which have one writer each
   - the locks of the knowledge folders, because a step that outlives a reload still
     holds its folder
   - the in-app channel, because an open notification stream outlives a reload
   - the tracker of the clones from GitHub, because a clone that runs outlives a reload
   - the relay, which keeps its connections and is bound to the closures of the newest
     daemon
3. **A replaced slot stops the piece before it first.** The replaced pieces are the
   notifier, the keep-awake, the export to monitoring, the Ollama and the `ollama serve`
   it started, and the project copies. The scheduler, the price list, the facts timer,
   the knowledge and the guided setup of agents are replaced too. An install or a
   sign-in that runs stops, and the person checks again.
4. **The knowledge is replaced whole.** The new one has the closures of this daemon and
   the code of this reload. Only what is on disk stays. The one before closes first, so
   one Knowledge prepares vectors. The next search opens the index file again. Unchanged
   sections are not embedded again.
5. **Only the newest engine starts scheduled runs.** The scheduler is one
   `AbortController` in a replaced slot. The reload aborts the one before.
6. **A listener has a stable id: `nightshift:<port>`.** Bun reloads a server of the same
   id in place. The listener stays, and the new handlers answer.
7. **The slot names never change.** A dev daemon that runs reloads into new code with
   the same names.
8. **One Yjs for the process.** The kept documents are Yjs documents, and a reload
   evaluates Yjs again too. The preload of the dev entry
   (`apps/server/src/hot-preload.ts`) gives every reload the one Yjs of the process.
9. **Starts run one after the other** (`oneStartAtATime`). A start runs once the start
   before it ended, also when that start failed. Without this, both starts take the same
   slots at once. Each makes a kept piece, so there are two leases. What one of them
   made in a replaced or handed-over slot is never stopped: a second scheduler, a second
   Link to each Host.
10. **A start waits for every stop before it** (`afterStops`). A stop that gave up at
    its bound goes on. It ends the slots by name, the lease too. So it would end the
    slots of the new start.
11. **A first start that fails gives everything up.** It stops what it started and gives
    the lease up, so the next start does not wait for it. A reload that fails keeps the
    lease: the listeners of the daemon before still answer.

The devices:

12. **The devices are handed over.** `startDevices` fills its slot itself. The runtime
    before lets go first, and its engine lets go of its runs. Then the next runtime
    takes the parts over and binds them to its own engine. The work hub, the applied
    commands and the calls served for a Host go on.
13. **The Devices online now are handed over.** The presence map (Device id to the time
    its link last answered) goes to the next engine's registry. A Device that was online
    before the reload is online after it, and nothing is logged.
14. **The pairings in progress are handed over.** They live in memory, so a pairing
    outlives no Host restart. A reload hands the map on, so a Device that asked for a
    code before the reload still joins under its own name.
15. **The Offers in use are handed over.** The sessions under each Offer (`slots`) and
    the calls under each (`calls`) outlive an admission. A session that runs on through
    the reload still counts against the session cap of its Offer.
16. **One devices start at a time.** `startDevices` queues each start behind the one
    before it. A start that failed ends its turn too.
17. **What can fail comes first.** `startNow` reads and checks the reach, the listen
    address and the certificate before it takes over. A start that fails then leaves the
    runtime before in place, and it keeps running.

## Consequences

- A new piece with timers, a child process or an open file needs a slot and a lifecycle.
  Without one, each reload leaves a copy that runs.
- A piece in a kept slot runs the code of the first start. Put a piece there only when
  it must outlive a reload.
- New in-memory state of a Host or a Device that a link, a code or a session depends on
  joins the handover. Else a save in development loses it.
- A check that can throw stays before `takeOver` in `startNow`.
- A rename of a slot breaks a dev daemon that runs: it needs a full restart.
- A change of the listener id makes each reload open a second listener on the port.
- Without the preload, a kept document fails the `instanceof` checks of the new Yjs.
- A full restart of the daemon still loses the pairings in progress. That is intended.
- A released daemon starts once. These rules cost it nothing.

## Where

- `packages/daemon/src/runtime/hot.ts`
- `packages/daemon/src/runtime/database.ts`
- `packages/daemon/src/daemon.ts`
- `packages/daemon/src/runtime/signals.ts`
- `packages/daemon/src/wire-devices.ts`
- `packages/daemon/src/wire-knowledge.ts`
- `packages/daemon/src/wire-projects.ts`
- `packages/daemon/src/http/serve.ts`
- `apps/server/src/hot-preload.ts`
- `packages/devices/src/wire.ts`
- `packages/devices/src/handover.ts`
- `packages/devices/src/devices/host/domain/pending.ts`
- `packages/devices/src/devices/registry/domain/paired-device.ts`
- `packages/devices/src/devices/offers/domain/offer-use.ts`
