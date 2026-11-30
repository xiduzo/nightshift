# 89. The phone has one client and one set of keys for each Host, and keeps only list reads

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The phone signs in to a Host with Better Auth, and only to a Host
(ADR 84).
The expo plugin keeps the session cookie in SecureStore, and the auth client keeps it in memory
too. React Native has no cookie jar of its own. A SecureStore key holds only letters, digits,
".", "-" and "_", and a Host address has other characters.

The phone keeps some reads in a file between starts, so its tabs show data at once. The file is
in the cache folder of the phone, one file for each Host and Person. It is not a safe place for
a secret. A write of the kept reads can still be on its way when a Person signs out.

## Decision

The client:

1. **One Host object for each address, for the whole app.** `hostAt` keeps them in a map. The
   auth client keeps the session cookie in memory. A second client of the same Host would miss
   a sign-in or a sign-out of the first.
2. **Each Host gets its own SecureStore keys for the session cookie.** The prefix is the app
   scheme and the address. A cookie never goes to another Host.
3. **A key takes the address with each character that is not a letter or a digit as "_".** The
   storage prefix of the cookie and the key of the push target of the phone follow this rule.
4. **The transport sends the session cookie itself.** It asks the auth client for the cookie
   and fetches with `credentials: "omit"`.
5. **The transport is `expo/fetch`.** It streams a response, so event iterators, such as the
   live log of a run, work.

The kept reads:

6. **The phone keeps a fixed list of reads: what its tabs show first.** The list is
   `KEPT_PATHS`: `dashboard.summary`, `gates.list`, `runs.list`, `projects.list`, `flows.list`,
   `schedules.list` and `spaces.list`.
7. **The phone does not keep the detail of a run.** It is large, and the phone reads it when
   the person opens the run.
8. **The phone does not keep a stream, the session or a read that may hold a secret.**
9. **The session cookie stays in memory where a screen needs it.** The screen that shows the
   pictures of a Gate asks the auth client for the cookie and holds it in its state. It never
   puts the cookie in the kept cache.
10. **The cache remembers the keys of Persons who signed out.** A write for such a key does
    nothing, so a write still on its way does not bring their reads back. A new sign-in removes
    the key from that list.

## Consequences

- Code gets a Host from `hostAt`. A second auth client for an address breaks sign-in and
  sign-out.
- Two addresses that differ only in characters other than letters and digits get the same
  keys.
- A transport without streaming stops the live log of a run.
- A new read that a tab shows first gets a line in `KEPT_PATHS`. Check first that it holds no
  secret and is small.
- The list of signed-out keys is in memory. It protects against a late write of the same start
  of the app only.

## Where

- `apps/mobile/src/features/access/host.ts`
- `apps/mobile/src/features/access/host-provider.tsx`
- `apps/mobile/src/shared/api/auth-client.ts`
- `apps/mobile/src/shared/api/transport.ts`
- `apps/mobile/src/features/notifications/retry.ts`
- `apps/mobile/src/shared/api/kept-queries.ts`
- `apps/mobile/src/shared/api/kept-cache.ts`
- `apps/mobile/src/features/gates/briefing/ask-files.tsx`
