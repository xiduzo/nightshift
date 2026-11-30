# 123. Each session has its own sandbox, over the worktree of the run

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Every harness session runs in a local-process sandbox of TanStack AI, in the worktree of
the run. Three facts shape how Night Shift defines it:

- The sandbox middleware keys its in-memory instances by sandbox id and thread id.
- The adapters read the workspace projection, so a workspace is required. The default root
  writes the projection marker under `<cwd>/<cwd>/`.
- The package root loads its heavy parts on first use (TECH.md). The desktop bundle left
  the sandbox out of its lazy namespace (commit 94f38b59).

## Decision

1. **One sandbox id for each session.** The id is `nightshift-<uuid>`. Sessions that run
   at the same time never share a sandbox.
2. **The workspace has the root `.`.** With a local-process `dir`, the virtual
   `/workspace` is `input.cwd`. The relative root keeps the projection marker at the top
   of `input.cwd`. Without skills the projection writes only that marker, never a config
   file. The marker is removed afterwards.
3. **The sandbox never deletes the worktree.** `removeOnDestroy` is false.
4. **The sandbox and its MCP server SDK load with the package root.** The harness
   adapters, the decider providers and the MCP client still load on their first session or
   call. A test imports the root in a fresh process and lists what loaded.

## Consequences

- A fixed sandbox id lets two sessions share one instance.
- The default root leaves a doubled folder in the worktree of the run.
- A lazy import of the sandbox can vanish from the desktop bundle again. The test for the
  lazy packages does not name the sandbox for that reason.
- Point 4 can go when the desktop bundler keeps lazy namespaces.

## Where

- `packages/agents/src/session/adapter-session.ts`
- `packages/agents/src/index.test.ts`
