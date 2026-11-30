# 181. The phone keeps only list reads between starts

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The phone keeps some reads in a file between starts, so its tabs show data at
once. The file is in the cache folder of the phone, one file for each Host and
Person. It is not a safe place for a secret. The detail of a run is large.

A write of the kept reads can still be on its way when a Person signs out.

## Decision

1. **The phone keeps a fixed list of reads: what its tabs show first.** The
   list is `KEPT_PATHS`: `dashboard.summary`, `gates.list`, `runs.list`,
   `projects.list`, `flows.list`, `schedules.list` and `spaces.list`.
2. **The phone does not keep the detail of a run.** The reason: it is large,
   and the phone reads it when the person opens the run.
3. **The phone does not keep a stream, the session or a read that may hold a
   secret.**
4. **The session cookie stays in memory where a screen needs it.** The screen
   that shows the pictures of a Gate asks the auth client for the cookie and
   holds it in its state. It never puts the cookie in the kept cache.
5. **The cache remembers the keys of Persons who signed out.** A write for
   such a key does nothing. The reason: a write still on its way does not
   bring their reads back. A new sign-in removes the key from that list.

## Consequences

- A new read that a tab shows first gets a line in `KEPT_PATHS`. Check first
  that it holds no secret and is small.
- A screen that needs the cookie asks the auth client for it.
- The list of signed-out keys is in memory. It protects against a late write
  of the same start of the app only.

## Where

- `apps/mobile/src/shared/api/kept-queries.ts`
- `apps/mobile/src/shared/api/kept-cache.ts`
- `apps/mobile/src/features/gates/briefing/ask-files.tsx`
