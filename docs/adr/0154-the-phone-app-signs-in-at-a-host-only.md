# 154. The phone app signs in at a Host only

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Better Auth accepts a sign-in only from an origin it trusts. The phone app
(`apps/mobile`) has its own scheme, `nightshift://`. `@better-auth/expo` sends it in the
`expo-origin` header. Its server plugin turns that header into the origin of the
request. Expo Go and development builds use `exp://`. The plugin trusts that scheme
itself, only while `NODE_ENV` is `development`.

A person can change the addresses of a Host in the settings while the daemon runs.
Better Auth also asks for the trusted origins once at its start, before the settings
exist.

## Decision

1. **Only a Host trusts the phone scheme** (`hostAuthOrigins`). The pattern
   `nightshift://` has no host, so it matches every address of that scheme. A phone
   signs in to a Host, never to a computer that is not one.
2. **The phone scheme only lets Better Auth accept the sign-in.** It is not in
   `trustedOriginsOf`, so it never gets the local session. A web page never has this
   origin, so the scheme opens nothing to a browser.
3. **A browser may sign in at any address of the Host.** Better Auth trusts the
   addresses from the settings, besides the desktop app and the daemon's own pages.
4. **The trusted origins are a function, read per request.** A change of the settings
   counts on the next request, with no restart. The function must also answer before
   the settings exist.
5. **The origin tests ask the matcher of Better Auth and the expo plugin directly.**
   Better Auth skips its origin check under `bun test`. The tests call them as a sign-in
   request would.

## Consequences

- A phone cannot sign in to a computer that is not a Host. The person makes the
  computer a Host first.
- Do not add the phone scheme to `trustedOriginsOf`. That list decides who gets the
  local session.
- A test that sends a sign-in request with a wrong origin proves nothing under
  `bun test`. Keep the direct calls while Better Auth skips its check there.

## Where

- `packages/daemon/src/http/origins.ts`
- `packages/daemon/src/http/origins.test.ts`
- `packages/daemon/src/wire-auth.ts`
