# 63. A session has its own sandbox and the environment of the person

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Every harness session runs in a local-process sandbox of TanStack AI, in the worktree of
the run. Night Shift runs the CLIs of the person with the logins of the person. Four facts
shape how Night Shift defines the sandbox:

- The sandbox middleware keys its in-memory instances by sandbox id and thread id.
- The adapters read the workspace projection, so a workspace is required. The default root
  writes the projection marker under `<cwd>/<cwd>/`.
- TanStack AI passes only a few host variables to a sandbox by default.
- The login shell of a harness can change the order of PATH after the harness starts.

## Decision

1. **One sandbox id for each session.** The id is `nightshift-<uuid>`. Sessions that run
   at the same time never share a sandbox.
2. **The workspace has the root `.`.** With a local-process `dir`, the virtual
   `/workspace` is `input.cwd`. The relative root keeps the projection marker at the top
   of `input.cwd`. Without skills the projection writes only that marker, never a config
   file. The marker is removed afterwards.
3. **The sandbox never deletes the worktree.** `removeOnDestroy` is false.
4. **A session gets the whole host environment, less the scrubbed names.** The CLIs need
   it: `USER` for the keychain, `SSH_AUTH_SOCK`, `GH_TOKEN`, `CLAUDE_CONFIG_DIR`. The
   sandbox gets every name of `process.env` in `passEnv`. `scrubEnv` takes out the names
   that a harness must never see.
5. **The launcher folder of a step is first on PATH in the shell too.** A harness can name
   a script that it sources before each shell command. For Claude Code that is
   `CLAUDE_ENV_FILE`. The script puts the launcher folder first on PATH again.

## Consequences

- A fixed sandbox id lets two sessions share one instance.
- The default root leaves a doubled folder in the worktree of the run.
- A variable that a harness must not see needs a name on `scrubEnv`. Nothing else keeps it
  out.
- Without point 5, a command can run the real CLI and not the launcher of the step.

## Where

- `packages/agents/src/session/adapter-session.ts`
