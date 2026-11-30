# 178. The app updates a followed run on the lock screen

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The phone shows a run that the person follows on the lock screen. On iOS that
is a Live Activity. On Android it is an ongoing notification.

The push of Night Shift goes through Expo. Expo cannot send Live Activity
updates. So only the app can update what the lock screen shows, and only while
the app runs.

## Decision

1. **iOS: one Live Activity for each followed run, started and updated from
   the app while it runs.** After a while in the background the activity shows
   "out of date". It catches up when the app opens again. The reason: the push
   goes through Expo, which cannot send Live Activity updates.
2. **Android: a notification that the app does not update for one hour goes
   away.** Each update starts the hour again. The reason: a run that the app
   cannot follow any more, because the app was closed, does not stay in the
   shade for good.

## Consequences

- The lock screen can show an old state of a run while the app is in the
  background or closed.
- A run on Android leaves the shade after one hour without an update from
  the app.
- Decision 1 can go when the push of Night Shift can send Live Activity
  updates.

## Where

- `apps/mobile/src/features/widgets/lock-screen.ios.tsx`
- `apps/mobile/src/features/widgets/lock-screen.android.tsx`
