# 197. A night runs from source, under a watchdog

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

`bun run night` is the stable daemon for a night. It builds the web app,
then it serves the API server and the built web app. `docs/PLAN.md`
("Nights") tells how to use it.

Two facts shape the script:

- `@nightshift/db` finds its migrations folder next to its source.
- The server can stop responding while it still answers HTTP. Its timers
  stop (a Bun bug), or it hangs. Its `/health` then answers 503, or
  nothing.

## Decision

1. **The server runs from source with plain `bun`.** There is no `--hot`
   and no file watcher. Bun loads the module graph once, at start. So an
   edit to the source tree never restarts a running night. Development
   happens in a separate git worktree with `bun run dev`.
2. **The server is not a bundle.** A bundle would lose the db migrations
   folder.
3. **The web app is a production build, served by `vite preview`.**
4. **A watchdog in the script restarts a server that does not respond.** It
   asks `/health` every 15 s, with 5 s for an answer. It starts 60 s after
   the server starts, because a new server sets up its database first.
   After two failed checks in a row it stops the server with SIGTERM, and
   with SIGKILL 5 s later. Then it starts the server again, and the server
   picks up its runs.
5. **The watchdog runs in the process of the script.** Its timers go on
   whatever the server does. A check inside the server would stop with the
   timers of the server.

## Consequences

- A change of the source reaches a night only after a restart of
  `bun run night`.
- A bundled server needs another way to find the migrations first.
- `/health` must answer 503 when the timers of the server stop. The
  watchdog reads nothing else.
- After a restart by the watchdog, the server picks up its runs.
- The watchdog stays also when Bun fixes its timers: a server can still
  hang.

## Where

- `scripts/night.ts`
