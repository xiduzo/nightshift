# 149. Only a request from this computer gets the local session

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A person who uses Night Shift on their own computer does not sign in. A request from
this computer without a session goes in with the local session of the owner.

The loopback address alone does not prove who sent a request. A proxy or a tunnel on
this computer connects from the loopback for another computer. A page of another site in
a browser on this computer also calls from the loopback. A Device can run on this
computer too, or come through a local tunnel.

## Decision

1. **A request is from this computer only when all four hold** (`isThisComputer`):
   - It comes from a loopback address: `::1`, `127.*` or `::ffff:127.*`.
   - It goes to a loopback name: `localhost`, `127.0.0.1` or `[::1]`.
   - It carries no header of a proxy.
   - It has no `Origin`, or the origin of one of Night Shift's own pages
     (`trustedOrigins`).

   Only these requests get the local session. The procedures and the sync socket both
   ask this one function.
2. **A header of a proxy or a tunnel ends the trust.** The headers are `forwarded`,
   `x-forwarded-for`, `x-forwarded-host`, `x-real-ip`, `cf-connecting-ip` and
   `tailscale-user-login`. Caddy, Traefik, Tailscale Serve and Funnel, Cloudflare Tunnel
   and frp add them. A request with one came from another computer through a program on
   this one.
3. **The name in the URL catches a tunnel that adds no header.** A tunnel that passes
   the bytes on as they are keeps the public name of the Host in the URL. That name is
   not a loopback name.
4. **A request with a Device key is a Device.** A request with `Authorization: Bearer`
   is never the Person of this computer, even from a loopback address.
5. **The rate limits read the address of the connection.** On every request to Better
   Auth, the daemon drops the `x-nightshift-peer` header that a client sent. It then
   sets the header to the address Bun saw. A client cannot choose its own address to
   avoid a limit. Sign-in limits count per computer without a proxy in front.

## Consequences

- A person who opens Night Shift through a proxy, a tunnel or another name signs in.
  That is the intent.
- A new proxy or tunnel that adds its own header needs that header in the list.
- A new route that gives the local session must ask `isThisComputer`. It must not test
  the address itself.
- A page of another site in a local browser gets no local session, because its `Origin`
  is not trusted.

## Where

- `packages/daemon/src/http/this-computer.ts`
- `packages/daemon/src/http/context.ts`
- `packages/daemon/src/http/app.ts`
- `packages/auth/src/auth.ts`
