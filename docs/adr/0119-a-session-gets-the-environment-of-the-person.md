# 119. A session gets the environment of the person, and the PATH as it is now

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Night Shift runs the CLIs of the person with the logins of the person. Three facts work
against that:

- TanStack AI passes only a few host variables to a sandbox by default.
- Plain `Bun.which(name)` keeps the PATH that the process started with. The desktop app
  sets its PATH after it starts, because a start from the Finder has a short one.
- The login shell of a harness can change the order of PATH after the harness starts.

## Decision

1. **A session gets the whole host environment, less the scrubbed names.** The CLIs need
   it: `USER` for the keychain, `SSH_AUTH_SOCK`, `GH_TOKEN`, `CLAUDE_CONFIG_DIR`. The
   sandbox gets every name of `process.env` in `passEnv`. `scrubEnv` takes out the names
   that a harness must never see.
2. **Programs are looked up with the PATH as it is now.** `findProgram` passes
   `process.env.PATH` to `Bun.which`. Code uses it, and never plain `Bun.which(name)`.
3. **The launcher folder of a step is first on PATH in the shell too.** A harness can name
   a script that it sources before each shell command. For Claude Code that is
   `CLAUDE_ENV_FILE`. The script puts the launcher folder first on PATH again.

## Consequences

- A variable that a harness must not see needs a name on `scrubEnv`. Nothing else keeps it
  out.
- A plain `Bun.which(name)` misses a program on a desktop app that started from the
  Finder.
- Without point 3, a command can run the real CLI and not the launcher of the step.
- Point 2 can go when `Bun.which` reads the PATH as it is now.

## Where

- `packages/agents/src/session/adapter-session.ts`
- `packages/agents/src/port/find-program.ts`
