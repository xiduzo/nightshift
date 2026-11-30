# 199. A push is claimed before it goes out and found by its key

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A notification has a key: the id of one notification on every screen. A
second notification of a key replaces the first, and an answer to a Gate
takes its notification back everywhere. The delivery log holds one entry
for each push, with the targets it went to and the targets it holds.

Three things can go wrong:

- The daemon can crash between the decision to push and the push.
- Apple refuses a push whose collapse id is longer than 64 bytes
  (`InvalidCollapseId`). The key of a Gate or of a missed schedule can be
  longer.
- A Space move takes runs to a Space for which another daemon sends the
  pushes.

## Decision

1. **A key joins its ids with colons.** A Gate is `runId:stepId`. Run and
   step ids are UUIDs and hold no colon, so the parts of a key never mix.
2. **The claim of a push names every target before the push goes out.** The
   entry has the status `sending` and holds all targets until the push went
   out. A crash before then leaves them all to the next check.
3. **The collapse id is the key, or a hash of a long key.** A key of at
   most 64 bytes is its own collapse id. A longer key becomes its SHA-256
   hash in base64url. The phone finds a notification by the key in its
   data, never by the collapse id, so the hash changes nothing else.
4. **On a Space move, the entries of the moved runs take the new Space.**
   When this daemon does not send the pushes of that Space, it drops what
   it still holds or was about to send (`sending`, `held`, `quiet`). The
   sender of that Space notifies for those runs now. What went out stays,
   so its withdraw still reaches each screen.

## Consequences

- An id with a colon in it would break point 1. A new kind of key must
  keep its parts free of colons, or use fixed words between them as
  `runId:end:<seq>` does.
- After a crash, the next check finds each entry that still says `sending`
  and sends it. No target is lost.
- No code may read the collapse id to find a notification. The key in the
  data is the only identity.
- After a Space move, a notification that already showed can still be
  withdrawn by this daemon.

## Where

- `packages/notifications/src/contract/keys.ts`
- `packages/notifications/src/notifications/notifier/domain/pushes.ts`
- `packages/notifications/src/channels/expo.ts`
- `packages/notifications/src/deliveries/moved.ts`
