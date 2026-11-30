# 90. A Device gets a key from a pairing, and the Host checks the key itself

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Device pairs with a Host by device authorization (RFC 8628), with the device
authorization plugin of Better Auth. A Person who is signed in on the Host
enters the code and approves it. The Device then gets a Device key, which is a
key of the API key plugin.

Three facts of the plugins matter:

- CVE-2026-45337 let another Person approve a code in Better Auth 1.6.0 to
  1.6.10. Better Auth 1.6.11 or later binds a code to the first Person who
  reviews it.
- The device authorization plugin names the client only to the Person who holds
  the code.
- The check of the API key plugin writes the row of the key on every call. The
  plugin can also limit a key by a count of requests.

A Device calls its Host every few seconds.

## Decision

1. **Night Shift needs Better Auth 1.6.11 or later.** A code belongs to the
   first Person who reviews it. Only they can approve it from then on. The
   Person enters the code that the other computer shows, sees which computer
   asks, and allows or declines it. Entering the code holds it for this Person.
2. **A review without a client is a refusal.** When the answer of the plugin has
   no `clientId`, another Person holds the code. The use case refuses with
   `forbidden`.
3. **The session token of the plugin is never handed out.** It is deleted the
   moment it is made. On approval the Device learns only the Person who
   approved. The Host then gives it a Device key.
4. **The rate limit of the API key plugin is off.** A count of requests would
   stop a Device that works as it should. Idle expiry ends a key that nobody
   uses.
5. **A Host checks a Device key itself, against its hash.** It keeps a valid key
   in memory for `VERIFIED_MS` (60 s). Revoking a key drops it from memory at
   once.
6. **A key expires after `idleDays` without use** (30 by default). Every use
   moves the expiry on, at most once a day. That is the only write, so a busy
   Device does not write on every call.

## Consequences

- An upgrade or downgrade of Better Auth must stay at 1.6.11 or later.
- Every path that revokes a key must drop it from memory. If one does not, the
  key works for up to 60 s more.
- A Device that is silent for `idleDays` must pair again.
- Point 5 can go when the check of the plugin no longer writes on every call.

## Where

- `packages/auth/src/devices/pairing/domain/pairing.ts`
- `packages/auth/src/devices/pairing/application/review-pairing.ts`
- `packages/auth/src/devices/device-keys/domain/device-keys.ts`
- `packages/auth/src/auth.ts`
- `apps/web/src/features/devices/pair-device-dialog.tsx`
