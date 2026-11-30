# 187. A Host limits sign-in in every mode, and fails closed

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Host can face the internet in any mode, also without a proxy in front. Better
Auth has defaults that do not fit that:

- Better Auth turns its rate limit on in production only.
- The rate limit counts by the address of the client. Without a proxy, no header
  holds that address.
- The OAuth helper of the expo plugin redirects to any https site. Night Shift
  has no OAuth sign-in. The phone needs only the origin of the plugin.

A Host can require two-factor sign-in with `NIGHTSHIFT_REQUIRE_TWO_FACTOR`
(`nightshift serve --require-two-factor`).

## Decision

1. **The rate limit is on, whatever `NODE_ENV` says.** Sign-in and the
   two-factor check each allow 5 tries in 60 seconds.
2. **The daemon names the computer at the other end of the connection.** It sets
   the header `x-nightshift-peer` on every request to Better Auth, and drops one
   that a client sends. So the sign-in limits count per computer without a
   proxy, and a client cannot forge the address.
3. **The rate limit reads the address in this order:** `cf-connecting-ip`
   (Cloudflare Tunnel), `x-forwarded-for` (a proxy), then `x-nightshift-peer`.
4. **The path `/expo-authorization-proxy` is disabled.**
5. **The two-factor policy throws on a value that is neither on nor off.** A
   typo never leaves a Host open.

## Consequences

- A dev daemon has the same sign-in limits as a Host in production.
- The daemon must keep setting `x-nightshift-peer` itself. If it passes the
  header of a client, the limit can be avoided.
- A Host with a wrong `NIGHTSHIFT_REQUIRE_TWO_FACTOR` does not start. The person
  fixes the value.
- Point 4 must be looked at again when Night Shift gets an OAuth sign-in.
- Point 1 can go when Better Auth turns the rate limit on in every mode.

## Where

- `packages/auth/src/auth.ts`
- `packages/auth/src/access/host-access/domain/host-access.ts`
