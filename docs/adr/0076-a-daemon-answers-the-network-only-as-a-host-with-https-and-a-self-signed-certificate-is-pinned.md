# 76. A daemon answers the network only as a Host with https, and a self-signed certificate is pinned

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The daemon serves the web app and, as a Host, other Devices. A daemon that answers the network
without TLS exposes a person's runs and keys. Some Hosts have their way out on the same
computer: Tailscale Serve, a tunnel or a proxy.

A Host with a certificate from an authority (Let's Encrypt through Tailscale, a reverse proxy,
Cloudflare) needs nothing more. A Host with a self-signed certificate has no authority that a
Device trusts.

## Decision

The listen address:

1. **Secure by default.** A daemon listens on this computer only, until it is a Host with an
   `https://` address. A loopback `http://` address never opens it to the network.
2. **This computer means `127.0.0.1`, not `localhost`.** The daemon binds the IPv4 loopback.
   Bun's server binds only `::1` for `localhost`, and a caller of `127.0.0.1` cannot reach
   that. `localhost` callers fall back to `127.0.0.1`. The network means `0.0.0.0`.
3. **A Host may listen on a narrower address.** `NIGHTSHIFT_LISTEN` (or `--listen`) sets the
   address a Host binds. `127.0.0.1` keeps a Host with a local way out off the LAN. A daemon
   that is not a Host always binds the loopback.

A self-signed certificate:

4. **A person compares two fingerprints at pairing.** The Device shows the SHA-256 fingerprint
   of the certificate it sees. The Host's Devices page shows the fingerprint of the
   certificate it serves. The Person compares the two and approves. The Device keeps that one
   certificate.
5. **The pin is the certificate itself, as the only authority.** From then on the Device trusts
   exactly that certificate for that Host (`tls.ca`), and nothing else. It is not a
   `checkServerIdentity` callback: Bun does not call one (TECH.md, "Known Pain Points").
6. **A changed certificate stops the link.**

## Consequences

- A Host with only `http://` addresses does not answer the network.
- The bind address and the `localhost` rewrite of the document channel go together (TECH.md,
  "Known Pain Points").
- A Host that gets a new self-signed certificate pairs its Devices again.
- The pin can become a callback when Bun calls `checkServerIdentity`. The rule stays: one
  certificate for one Host.

## Where

- `packages/devices/src/reach/reach.ts`
- `packages/devices/src/reach/tls.ts`
