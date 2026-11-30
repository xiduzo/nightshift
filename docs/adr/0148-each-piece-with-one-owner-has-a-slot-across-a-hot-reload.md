# 148. Each piece with one owner has a slot across a hot reload

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The dev daemon runs under `bun --hot`. On each reload, `bun --hot` evaluates every
module again, in the same process. It keeps `globalThis`. `createDaemon` runs again on
each reload.

Some pieces must have one owner in a process: the database client, the lease, a synced
document, the scheduler. Without a rule, each reload makes a second one. Two saves in a
row reload twice, and the two starts overlap.

## Decision

1. **Each piece that must have one owner has a slot on `globalThis`.** The daemon names
   each slot and its lifecycle once (`hotSlots`). Every daemon names its slots again, so
   the stop of the newest daemon knows them all.
2. **A kept slot stays as it is.** It is made on the first start of the process. The
   kept pieces are:
   - the database client, one for each database, so a reload leaks none
   - the lease
   - the synced documents, which have one writer each
   - the locks of the knowledge folders, because a step that outlives a reload still
     holds its folder
   - the in-app channel, because an open notification stream outlives a reload
   - the tracker of the clones from GitHub, because a clone that runs outlives a reload
   - the relay, which keeps its connections and is bound to the closures of the newest
     daemon
3. **A replaced slot stops the piece before it first.** The replaced pieces are the
   notifier, the keep-awake, the export to monitoring, the Ollama and the `ollama serve`
   it started, the project copies, the scheduler, the price list, the facts timer, the
   knowledge and the guided setup of agents. An install or a sign-in that runs stops,
   and the person checks again.
4. **The knowledge is replaced whole.** The new one has the closures of this daemon and
   the code of this reload. Only what is on disk stays. The one before closes first, so
   one Knowledge prepares vectors. The next search opens the index file again. Unchanged
   sections are not embedded again.
5. **Only the newest engine starts scheduled runs.** The scheduler is one
   `AbortController` in a replaced slot. The reload aborts the one before.
6. **The devices are handed over.** `startDevices` fills its slot itself. Its engine
   lets go of its runs. The work hub, the applied commands, the calls served for a Host,
   the Devices online and the pairings in progress go on.
7. **A listener has a stable id: `nightshift:<port>`.** Bun reloads a server of the same
   id in place. The listener stays, and the new handlers answer.
8. **The slot names never change.** A dev daemon that runs reloads into new code with
   the same names.
9. **One Yjs for the process.** The kept documents are Yjs documents, and a reload
   evaluates Yjs again too. The preload of the dev entry (`apps/server/src/hot-preload.ts`)
   gives every reload the one Yjs of the process. The new code reads the documents as
   its own.
10. **Starts run one after the other** (`oneStartAtATime`). A start runs once the start
    before it ended, also when that start failed. Without this, both starts take the same
    slots at once. Each makes a kept piece, so there are two leases. What one of them
    made in a replaced or handed-over slot is never stopped: a second scheduler, a
    second Link to each Host.
11. **A start waits for every stop before it** (`afterStops`). A stop that gave up at
    its bound goes on. It ends the slots by name, the lease too. So it would end the
    slots of the new start.
12. **A first start that fails gives everything up.** It stops what it started and gives
    the lease up, so the next start does not wait for it. A reload that fails keeps the
    lease: the listeners of the daemon before still answer.

## Consequences

- A new piece with timers, a child process or an open file needs a slot and a lifecycle.
  Without one, each reload leaves a copy that runs.
- A piece in a kept slot runs the code of the first start. Put a piece there only when
  it must outlive a reload.
- A rename of a slot breaks a dev daemon that runs: it needs a full restart.
- A change of the listener id makes each reload open a second listener on the port.
- Without the preload, a kept document fails the `instanceof` checks of the new Yjs.
- A released daemon starts once. These rules cost it nothing.

## Where

- `packages/daemon/src/runtime/hot.ts`
- `packages/daemon/src/daemon.ts`
- `packages/daemon/src/runtime/signals.ts`
- `packages/daemon/src/wire-devices.ts`
- `packages/daemon/src/wire-knowledge.ts`
- `packages/daemon/src/wire-projects.ts`
- `packages/daemon/src/http/serve.ts`
- `apps/server/src/hot-preload.ts`
