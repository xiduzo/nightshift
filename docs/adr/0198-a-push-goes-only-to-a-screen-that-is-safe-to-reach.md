# 198. A push goes only to a screen that is safe to reach

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Person registers push targets: a phone (an Expo push token) or a browser
(a Web Push subscription). The Host sends to them later, with nobody there.

- A browser subscribes with the public key of a VAPID key pair. The daemon
  signs its Web Push messages with that pair.
- A Web Push endpoint is a URL that the Host posts to. The Person gives it.
- A phone target belongs to a session. The session can end: signed out,
  expired or revoked. The phone may hold the session of another Person by
  then.

## Decision

1. **The daemon makes its VAPID key pair once and keeps it.** It makes the
   pair the first time a browser asks for the public key or a push goes
   out. The pair is the one row of `web_push_key`, and it never changes. A
   new pair loses every browser subscription.
2. **A Web Push endpoint must be on a known push service.** The services
   are Chrome and the browsers built on it (FCM), Firefox (Mozilla), Safari
   (Apple) and Edge (Windows). The hosts are `fcm.googleapis.com`,
   `android.googleapis.com`, `push.services.mozilla.com`, `push.apple.com`
   and `notify.windows.com`, and their subdomains. Any other address would
   let a Person make the Host call into its own network.
3. **A phone whose session ended gets nothing more.** Such a phone may hold
   the session of another Person by now.
4. **A phone whose session ended is forgotten, not only left out.**
   `listTargets` removes the target from the store when it finds the ended
   session. Night Shift asks for the targets before it pushes, and a list
   for the Person starts there too.

## Consequences

- A change or a loss of the `web_push_key` row ends every browser
  subscription of that daemon. Each browser must subscribe again.
- A new browser push service needs a line in `WEB_PUSH_HOSTS` before its
  browsers can subscribe.
- A target that was forgotten does not come back. The phone must register
  again.
- A push to a phone needs a read of the live sessions first.

## Where

- `packages/db/src/schema/notifications.ts`
- `packages/notifications/src/channels/vapid-keys.ts`
- `packages/notifications/src/notifications/targets/domain/push-targets.ts`
- `packages/notifications/src/notifications/targets/application/list-targets.ts`
