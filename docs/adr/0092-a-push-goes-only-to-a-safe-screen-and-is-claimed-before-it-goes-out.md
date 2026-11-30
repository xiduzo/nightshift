# 92. A push goes only to a screen that is safe to reach, and is claimed before it goes out

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Person registers push targets: a phone (an Expo push token) or a browser (a Web Push
subscription). The Host sends to them later, with nobody there.

- A browser subscribes with the public key of a VAPID key pair. The daemon signs its Web Push
  messages with that pair.
- A Web Push endpoint is a URL that the Host posts to. The Person gives it.
- A phone target belongs to a session. The session can end: signed out, expired or revoked.
  The phone may hold the session of another Person by then.

A notification has a key: the id of one notification on every screen. A second notification
of a key replaces the first, and an answer to a Gate takes its notification back everywhere.
The delivery log holds one entry for each push, with the targets it went to and the targets it
holds. Three things can go wrong:

- The daemon can crash between the decision to push and the push.
- Apple refuses a push whose collapse id is longer than 64 bytes (`InvalidCollapseId`). The
  key of a Gate or of a missed schedule can be longer.
- A Space move takes runs to a Space for which another daemon sends the pushes.

## Decision

The targets:

1. **The daemon makes its VAPID key pair once and keeps it.** It makes the pair the first time
   a browser asks for the public key or a push goes out. The pair is the one row of
   `web_push_key`, and it never changes. A new pair loses every browser subscription.
2. **A Web Push endpoint must be on a known push service.** The services are Chrome and the
   browsers built on it (FCM), Firefox (Mozilla), Safari (Apple) and Edge (Windows). The hosts
   are `fcm.googleapis.com`, `android.googleapis.com`, `push.services.mozilla.com`,
   `push.apple.com` and `notify.windows.com`, and their subdomains. Any other address would
   let a Person make the Host call into its own network.
3. **A phone whose session ended gets nothing more, and is forgotten.** `listTargets` removes
   the target from the store when it finds the ended session. Night Shift asks for the targets
   before it pushes, and a list for the Person starts there too.

A push:

4. **A key joins its ids with colons.** A Gate is `runId:stepId`. Run and step ids are UUIDs
   and hold no colon, so the parts of a key never mix.
5. **The claim of a push names every target before the push goes out.** The entry has the
   status `sending` and holds all targets until the push went out. A crash before then leaves
   them all to the next check.
6. **The collapse id is the key, or a hash of a long key.** A key of at most 64 bytes is its
   own collapse id. A longer key becomes its SHA-256 hash in base64url. The phone finds a
   notification by the key in its data, never by the collapse id, so the hash changes nothing
   else.
7. **On a Space move, the entries of the moved runs take the new Space.** When this daemon does
   not send the pushes of that Space, it drops what it still holds or was about to send
   (`sending`, `held`, `quiet`). The sender of that Space notifies for those runs now. What
   went out stays, so its withdraw still reaches each screen.

## Consequences

- A change or a loss of the `web_push_key` row ends every browser subscription of that daemon.
  Each browser must subscribe again.
- A new browser push service needs a line in `WEB_PUSH_HOSTS` before its browsers can subscribe.
- A target that was forgotten does not come back. The phone must register again.
- A push to a phone needs a read of the live sessions first.
- An id with a colon in it would break point 4. A new kind of key must keep its parts free of
  colons, or use fixed words between them as `runId:end:<seq>` does.
- After a crash, the next check finds each entry that still says `sending` and sends it. No
  target is lost.
- No code may read the collapse id to find a notification. The key in the data is the only
  identity.
- After a Space move, this daemon can still withdraw a notification that already showed.

## Where

- `packages/db/src/schema/notifications.ts`
- `packages/notifications/src/channels/vapid-keys.ts`
- `packages/notifications/src/channels/expo.ts`
- `packages/notifications/src/notifications/targets/domain/push-targets.ts`
- `packages/notifications/src/notifications/targets/application/list-targets.ts`
- `packages/notifications/src/contract/keys.ts`
- `packages/notifications/src/notifications/notifier/domain/pushes.ts`
- `packages/notifications/src/deliveries/moved.ts`
