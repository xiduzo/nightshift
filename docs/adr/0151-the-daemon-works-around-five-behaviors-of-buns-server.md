# 151. The daemon works around five behaviors of Bun's server

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The daemon serves HTTP and WebSockets with `Bun.serve`. Five behaviors of Bun's server
gave a fault or a wrong message. Each has a small workaround in the daemon.

## Decision

1. **One request may wait 5 minutes for its answer** (`REQUEST_TIMEOUT_S`). Bun's own
   default is 10 seconds. It closed a run start that waited longer for a Device to copy
   its project. The 5 minutes are longer than the longest start: `START_DEADLINE_MS`
   (4 minutes) plus the margin of the caller. So the deadlines of the calls answer
   first.
2. **A failed listen checks the address before it reads the code.** On macOS, Bun says
   `EADDRINUSE` for every failed listen. It says so also for an address that is not this
   computer's and for a name without an address. On Linux such an address gives
   `EADDRNOTAVAIL`, `EINVAL` or a failed lookup. So the daemon first listens on the
   address with a free port (port 0). When that fails too, the address is the fault.
   Else `EADDRINUSE` means that the port is taken. Any other error stays as it is, for
   example a certificate that Bun refuses.
3. **The address of a listener is written out when `server.url` throws.** Bun's `url`
   throws for an IPv6 address with a zone (`fe80::1%lo0`). The log then gets the
   address from the protocol, the hostname and the port.
4. **The relay copies the request before the upgrade.** Bun empties the headers of the
   request once it upgrades to a WebSocket. The relay still needs them for the session.
5. **A pong is activity, like a message.** Bun answers the pings itself, so the relay
   sees no ping. The pong of the peer touches the connection.

## Consequences

- A call that can take longer than 5 minutes needs its own answer before then, or a
  higher `REQUEST_TIMEOUT_S`. Raise it also when `START_DEADLINE_MS` grows.
- The person reads the true cause of a failed listen: the port is taken, or the
  computer has no such address.
- Without the copy, a sync connection arrives without its headers.
- Without the pong handler, a quiet connection that only answers pings counts as idle.
- Each workaround can go when Bun changes the behavior. Check each one on a Bun update.

## Where

- `packages/daemon/src/http/serve.ts`
- `packages/daemon/src/sync/sync.ts`
- `packages/engine/src/runs/start/domain/start-deadline.ts`
