# 138. A self-signed Host certificate is pinned as the only authority

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Host with a certificate from an authority (Let's Encrypt through
Tailscale, a reverse proxy, Cloudflare) needs nothing more. A Host with a
self-signed certificate has no authority that a Device trusts.

The usual way to pin a certificate is a `checkServerIdentity` callback.
Bun 1.3's `fetch` and `WebSocket` do not call `checkServerIdentity`.

## Decision

1. **A person compares two fingerprints at pairing.** The Device shows the
   SHA-256 fingerprint of the certificate it sees. The Host's Devices page
   shows the fingerprint of the certificate it serves. The Person compares
   the two and approves. The Device keeps that one certificate.
2. **The pin is the certificate itself, as the only authority.** From then
   on the Device trusts exactly that certificate for that Host (`tls.ca`),
   and nothing else. It is not a callback.
3. **A changed certificate stops the link.**
4. **The socket of the document channel uses Bun's `WebSocket` options.**
   Bun's `WebSocket` takes an options object, with `tls` in it. The DOM type
   takes protocols only, so the code casts the constructor to Bun's type.

## Consequences

- A Host that gets a new self-signed certificate must pair its Devices
  again.
- The code runs on Bun only. A runtime whose `WebSocket` takes no `tls`
  option connects without the pin, or fails.
- The pin can become a callback when Bun calls `checkServerIdentity`. The
  rule stays: one certificate for one Host.

## Where

- `packages/devices/src/reach/tls.ts`
