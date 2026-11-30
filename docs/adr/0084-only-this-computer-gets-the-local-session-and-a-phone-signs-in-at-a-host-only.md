# 84. Only this computer gets the local session, and a phone signs in at a Host only

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A person who uses Night Shift on their own computer does not sign in. A request from
this computer without a session goes in with the local session of the owner.

The loopback address alone does not prove who sent a request. A proxy or a tunnel on
this computer connects from the loopback for another computer. A page of another site in
a browser on this computer also calls from the loopback. A Device can run on this
computer too, or come through a local tunnel.

Better Auth accepts a sign-in only from an origin it trusts. The phone app
(`apps/mobile`) has its own scheme, `nightshift://`. `@better-auth/expo` sends it in the
`expo-origin` header, and its server plugin turns that header into the origin of the
request. Expo Go and development builds use `exp://`. The plugin trusts that scheme
itself, only while `NODE_ENV` is `development`.

A person can change the addresses of a Host in the settings while the daemon runs.
Better Auth also asks for the trusted origins once at its start, before the settings
exist.

## Decision

1. **A request is from this computer only when all four hold** (`isThisComputer`):
   - It comes from a loopback address: `::1`, `127.*` or `::ffff:127.*`.
   - It goes to a loopback name: `localhost`, `127.0.0.1` or `[::1]`.
   - It carries no header of a proxy.
   - It has no `Origin`, or the origin of one of Night Shift's own pages
     (`trustedOriginsOf`).

   Only these requests get the local session. The procedures and the sync socket both
   ask this one function.
2. **A header of a proxy or a tunnel ends the trust.** The headers are `forwarded`,
   `x-forwarded-for`, `x-forwarded-host`, `x-real-ip`, `cf-connecting-ip` and
   `tailscale-user-login`. Caddy, Traefik, Tailscale Serve and Funnel, Cloudflare Tunnel
   and frp add them.
3. **The name in the URL catches a tunnel that adds no header.** A tunnel that passes
   the bytes on as they are keeps the public name of the Host in the URL. That name is
   not a loopback name.
4. **A request with a Device key is a Device.** A request with `Authorization: Bearer`
   is never the Person of this computer, even from a loopback address.
5. **Only a Host trusts the phone scheme** (`hostAuthOrigins`). The pattern
   `nightshift://` has no host, so it matches every address of that scheme. A phone
   signs in to a Host, never to a computer that is not one.
6. **The phone scheme only lets Better Auth accept the sign-in.** It is not in
   `trustedOriginsOf`, so it never gets the local session. A web page never has this
   origin, so the scheme opens nothing to a browser.
7. **A browser may sign in at any address of the Host.** Better Auth trusts the
   addresses from the settings, besides the desktop app and the daemon's own pages.
8. **The trusted origins are a function, read per request.** A change of the settings
   counts on the next request, with no restart. The function also answers before the
   settings exist.

ADR 88
holds the limits on a sign-in.

## Consequences

- A person who opens Night Shift through a proxy, a tunnel or another name signs in.
  That is the intent.
- A new proxy or tunnel that adds its own header needs that header in the list.
- A new route that gives the local session asks `isThisComputer`. It does not test the
  address itself.
- A page of another site in a local browser gets no local session, because its `Origin`
  is not trusted.
- A phone cannot sign in to a computer that is not a Host. The person makes the
  computer a Host first.
- Do not add the phone scheme to `trustedOriginsOf`. That list decides who gets the
  local session.

## Where

- `packages/daemon/src/http/this-computer.ts`
- `packages/daemon/src/http/context.ts`
- `packages/daemon/src/http/app.ts`
- `packages/daemon/src/http/origins.ts`
- `packages/daemon/src/wire-auth.ts`
- `packages/auth/src/auth.ts`
