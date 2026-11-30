# 135. A leave and a merge never wait without end

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

When a computer leaves its home Host, it ends the link, drops the copies of
the Person's other Devices and deletes the key of the Host. The key store
can be a keychain, and a keychain may wait for a person to answer a prompt.

A leave can stop halfway. A join saves its new key first, then its link.

A merge and a split of Personal wait until the runs are done. A merge can
leave Projects in its old Space, and Night Shift moves them later. Each try
of that move makes a copy of the database first.

## Decision

1. **The delete of a key has a time limit.** `dropKey` races the key store
   against `KEY_WAIT_MS` (5 000 ms). A key store may wait for a person, and
   nothing in the leave waits with it. A key that stays is reported as
   `keyKept`.
2. **A leave has a fixed order.** After the link is marked as revoked, no
   step stops the next one. The link stops first, because it gives the
   copies. Then the copies go. The key is last, because its store may wait
   for a person.
3. **What a stopped leave left goes once, at start.** `beforeLinks` runs
   before the links and before a join. It drops the copies and the key of a
   Host without access. It does not run later: a join saves its new key
   first, then its link, and a later run would delete that new key.
4. **An interrupted run does not hold a merge or a split.** `NOT_DONE` is
   `running`, `waiting` and `sleeping`. An interrupted run has ended, as a
   stopped run has. It moves along. Nobody can stop it to let the merge
   continue.
5. **A late move that failed is not tried again.** When the move of the
   Projects fails after the copy of the database, the wait for that old
   Space becomes infinite. Each try makes a copy of the database.

## Consequences

- A slow keychain leaves a key behind. The next start tries the delete
  again.
- A step that is added to a leave must not come after the key, and must not
  stop the steps after it.
- The cleanup of a leave must not move to a timer. It would race a join.
- A late move that failed waits for the next start of the daemon, because
  the wait is in memory.
- If `interrupted` joins `NOT_DONE`, an interrupted run blocks a merge with
  no way out.

## Where

- `packages/devices/src/devices/membership/application/create-home-membership.ts`
- `packages/devices/src/devices/membership/application/late-projects.ts`
- `packages/devices/src/devices/membership/domain/words.ts`
