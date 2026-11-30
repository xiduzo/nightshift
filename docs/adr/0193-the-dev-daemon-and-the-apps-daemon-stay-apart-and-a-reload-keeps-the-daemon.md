# 193. The dev daemon and the app's daemon stay apart, and a reload keeps the daemon

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A developer can have two daemons on one computer: the one of the desktop app and
the one of `bun run dev`. The dev daemon listens on `DEFAULT_PORT` and reads
`PORT`.

The dev daemon runs under `bun --hot`. Every save evaluates the entry file
again, in the same process. `bun --hot` evaluates every module again on each
reload, Yjs too, and keeps `globalThis`. The daemon keeps its documents there.
After a reload they are of the Yjs before it. The code of the new Yjs fails
their `instanceof` checks. A save does not find its flow, and Yjs refuses a new
`Y.Map` ("Unexpected content type").

## Decision

1. **The daemon of the app has its own port.** It is `DESKTOP_PORT`, or
   `NIGHTSHIFT_DESKTOP_PORT` when that is set. The app does not read `PORT`: a
   shell that sets it for dev must not move the app onto the dev port.
2. **The window tells the web view the address of the daemon**
   (`window.nightshiftDaemonUrl`). So the `VITE_SERVER_URL` of the web build
   does not matter in the app.
3. **A preload loads Yjs once per process.** `hot-preload.ts` gives that one
   module to every reload. The documents that the daemon keeps and the new code
   then use the same Yjs.
4. **A reload hands the daemon over.** `startDaemon` hands the lease, the
   documents and the listeners over to the new daemon. The engine before it lets
   go of its runs.
5. **A first start that fails exits with code 1.** When the daemon cannot
   listen, the process says why and exits. A first start that refuses exits the
   same way.
6. **A reload that refuses keeps the daemon before it**, as any other error in a
   reload does. A save with a fault must not stop a daemon that works.

## Consequences

- The app and a dev daemon run side by side on one computer.
- The dev command must load `hot-preload.ts`. Without it, the first save after a
  reload fails.
- `bun run night` stops with code 1 when it cannot start, so a service manager
  sees the failure.
- The preload can go when `bun --hot` no longer evaluates Yjs again, or when the
  daemon keeps no document across a reload.

## Where

- `apps/desktop/src/features/daemon/daemon.ts`
- `apps/server/src/hot-preload.ts`
- `apps/server/src/main.ts`
