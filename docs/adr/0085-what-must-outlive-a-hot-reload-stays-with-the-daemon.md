# 85. What must outlive a hot reload stays with the daemon

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The dev daemon runs under `bun --hot`. A reload evaluates the modules again and builds new
adapters and a new Knowledge, while work goes on: a step writes its knowledge folder, a clone
runs, an `ollama serve` child runs. State that lives in a module or in an adapter is new and
empty after the reload. `bun --hot` keeps `globalThis`.

## Decision

1. **The daemon keeps one `KnowledgeFolderLocks` across the reload.** A Knowledge made
   beside a running step gets the same locks, so it leaves the folder of that step alone. A
   test proves it: the listing of the new Knowledge shows no file that the step still writes.
2. **The clones that run live in a `CloneTracker` that the daemon keeps.** Each new adapter
   goes on with it. The tracker holds the state of each clone, the clones that run and the
   starts that look at the folder.
3. **The process groups of the `ollama serve` children are a set on `globalThis`.** A group
   joins when Bun starts it and leaves when its leader ends. A child started before a reload
   is still found after it, so a later kill reaches it.

## Consequences

- State of work that runs across a reload must not live in an adapter or in a module
  variable. The daemon passes it in, or it is on `globalThis`.
- An adapter that makes its own locks or its own tracker loses the work in progress at the
  next reload: a reconcile can write into a step's folder, and a clone starts twice.
- An Ollama group kept in a module variable leaves its child without an owner after a reload.

## Where

- `packages/engine/src/knowledge/knowledge.test.ts`
- `packages/engine/src/projects/copies/domain/clones.ts`
- `packages/engine/src/ollama/starter.ts`
