# 132. A daemon listens on 127.0.0.1 until it is a Host with an https address

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The daemon serves the web app and, as a Host, other Devices. A daemon that
answers the network without TLS exposes a person's runs and keys.

Bun treats `localhost` in ways that differ between its parts:

- Bun's server, when it binds `localhost`, binds `::1` only. A caller of
  `127.0.0.1` cannot reach it.
- A `localhost` caller (curl, a browser, Bun's `fetch`) falls back from
  `::1` to `127.0.0.1`.
- Bun's `WebSocket` does not fall back from `::1` to `127.0.0.1`.

Some Hosts have their way out on the same computer: Tailscale Serve, a
tunnel or a proxy.

## Decision

1. **Secure by default.** A daemon listens on this computer only, until it
   is a Host with an `https://` address. A loopback `http://` address never
   opens it to the network.
2. **This computer means `127.0.0.1`, not `localhost`.** The daemon binds
   the IPv4 loopback. `127.0.0.1` callers reach it directly, and `localhost`
   callers fall back to it. The network means `0.0.0.0`.
3. **The document channel dials `127.0.0.1` for `localhost`.** Before the
   Hocuspocus socket opens, the host name `localhost` becomes `127.0.0.1`,
   because Bun's `WebSocket` does not fall back.
4. **A Host may listen on a narrower address.** `NIGHTSHIFT_LISTEN` (or
   `--listen`) sets the address a Host binds. It is for a Host whose way out
   runs on the same computer: `127.0.0.1` keeps it off the LAN. A daemon
   that is not a Host binds the loopback always.

## Consequences

- A Host with only `http://` addresses does not answer the network.
- The bind address and the rewrite in the document channel go together. If
  the daemon binds `localhost`, callers of `127.0.0.1` fail. If the rewrite
  goes, the document channel of a `localhost` address fails.
- Both rules for `localhost` can go when Bun binds both loopbacks for
  `localhost` and its `WebSocket` falls back as its `fetch` does.

## Where

- `packages/devices/src/reach/reach.ts`
- `packages/devices/src/links/document-channel.ts`
