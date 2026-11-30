# 140. Commands have their own stream, and every stream listens before it reads

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Device and a Host exchange run history over the streams of a Link. Rows
can come in large batches. A run can still be on its way to the computer
that walks it. A Command (a stop, an answer to a Gate) for a run must not
wait for either.

Each stream is a loop: read what there is, send it, wait for a change. A
change that lands between the read and the wait is lost until the next wake.

While an agent works, the spend of its session so far lands every few
seconds. Those events are more than half of all events, and only the latest
counts.

A viewer can follow the transcript of a step while it runs, over a link that
can drop and send again.

A lease is renewed at start. That renewal does not reach a Host whose link
is not up yet.

## Decision

1. **Commands travel on their own stream.** `sync.commands` sends the whole
   set of Commands for the runs the Device walks, then the whole set again
   each time it changes. They never wait behind rows, nor behind a run that
   is still on its way. The Commands of such a run wait until it arrived,
   however long that takes. They go as soon as a row lands.
2. **Every stream listens before it reads.** The push loop of the Device,
   and the row stream, the Commands stream and the pending stream of the
   Host each start to listen for a change first. Then they read. So nothing
   lands unseen between the two.
3. **The spend so far does not wake the exchange.** The engine's `onLanded`
   skips it. It goes with the next event that wakes the exchange, or at the
   next look when nothing else lands.
4. **The cursor of a live transcript is the entry's `seq`.** It grows by one
   for each entry in the run. Every receiver drops an entry at or below the
   last `seq` it has. So a resend is harmless, and a reconnect from a cursor
   has no duplicates and no gaps.
5. **Live entries are a cache.** The archive's copy, put when the step ends,
   stays the truth. A Host keeps a tail in memory only, from the first entry
   of the step, for `idleMs` after its last follower left. The default is 5
   minutes.
6. **The leases are renewed each time a link comes online.** It is a stream
   of the link, so it runs once for each online period. The link does not
   wait for it. A renewal that fails waits for the renewal of the next
   minute.

## Consequences

- A new loop of the exchange must take its listener before its read. The
  other order loses a change in a race that tests rarely show.
- Commands must not move into the row batches. A stop would then wait behind
  the rows.
- A spend so far can be late by one idle wait: 15 s on the push loop of a
  Device.
- A receiver of live entries must keep the drop rule. Without it, a resend
  shows an entry twice.
- A Host that restarts loses its tails. The viewer gets the entries again
  from the Walker, or from the archive when the step ended.

## Where

- `packages/devices/src/contract/sync/procedures.ts`
- `packages/devices/src/exchange/device-exchange.ts`
- `packages/devices/src/exchange/host-sync.ts`
- `packages/devices/src/exchange/run-history.ts`
- `packages/devices/src/exchange/feeds.ts`
- `packages/devices/src/wire-links.ts`
