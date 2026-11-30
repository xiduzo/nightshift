# 173. A push reads what it opens from the Host

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A tap on a push opens a screen: a run, a Gate or the inbox. A screen that
starts its read on the tap opens on a skeleton. The cache of the phone may
hold the data, but the push tells that the data changed.

## Decision

1. **A push reads what it opens as it comes, and again on a tap.** It reads
   its run (`runs.get`). For a Gate or the inbox it also reads the open Gates
   (`gates.list`). The screen then opens on data, not on a skeleton.
2. **Each read goes to the Host, also when the cache holds the data.** The
   reason: the push says that the data changed.
3. **The lock screen reads a run it follows the same way**
   (`useLockScreenFollow`).
4. **The app uses the prefetch once, behind the sign-in.**

## Consequences

- Each push costs one or two reads at the Host, also for data that did not
  change.
- A prefetch that respects the fresh time of the cache shows old data after a
  push. Do not add that.

## Where

- `apps/mobile/src/features/notifications/prefetch.ts`
