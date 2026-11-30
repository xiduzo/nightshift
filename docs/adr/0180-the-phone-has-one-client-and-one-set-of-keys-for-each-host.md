# 180. The phone has one client and one set of keys for each Host

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The phone signs in to a Host with Better Auth. The expo plugin keeps the
session cookie in SecureStore, and the auth client keeps it in memory too.

Three constraints of the platform apply.

- React Native has no cookie jar of its own.
- A SecureStore key holds only letters, digits, ".", "-" and "_". A Host
  address has other characters.
- The session reaches the Host state of the app one render later than
  `signIn` resolves.

## Decision

1. **One Host object for each address, for the whole app.** `hostAt` keeps
   them in a map. The reason: the auth client keeps the session cookie in
   memory, so a second client of the same Host misses a sign-in or a sign-out
   of the first.
2. **Each Host gets its own SecureStore keys for the session cookie.** The
   prefix is the app scheme and the address. The reason: a cookie never goes
   to another Host.
3. **A key takes the address with each other character as "_".** Each
   character that is not a letter or a digit becomes "_". The storage prefix
   of the cookie and the key of the push target of the phone follow this rule.
4. **The transport sends the session cookie itself.** It asks the auth client
   for the cookie and fetches with `credentials: "omit"`. The reason: React
   Native has no cookie jar.
5. **The transport is `expo/fetch`.** The reason: it streams a response, so
   event iterators, such as the live log of a run, work.
6. **The connect screen leaves only when the Host state says signed in.** The
   reason: tabs that still read "signed out" send the person straight back to
   the connect screen.

## Consequences

- Code gets a Host from `hostAt`. Code that builds a second auth client for
  an address breaks sign-in and sign-out.
- Two addresses that differ only in characters other than letters and digits
  get the same keys.
- A transport without streaming stops the live log of a run.
- The connect screen shows the busy state for one more render after the
  sign-in went through.

## Where

- `apps/mobile/src/features/access/host.ts`
- `apps/mobile/src/features/access/connect-screen.tsx`
- `apps/mobile/src/shared/api/auth-client.ts`
- `apps/mobile/src/shared/api/transport.ts`
- `apps/mobile/src/features/notifications/retry.ts`
