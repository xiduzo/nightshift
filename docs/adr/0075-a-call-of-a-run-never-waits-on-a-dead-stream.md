# 75. A call of a run never waits on a dead stream

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Host never dials a Device. A placed Device takes the calls of the runs its Host walks
over its own Link, as a stream, and sends the replies back.

A daemon that restarts, or a connection that dies without a close, can leave its old
stream open on the Host. A call that such a stream takes is never served, and the run
waits without end. The link can also drop while a session runs, and a `bun --hot` reload
replaces the work server while a session runs.

## Decision

1. **The hub is in memory.** A Host that stops loses its calls. Its runs are recovered
   like any interrupted run.
2. **The newest stream wins.** A Device takes its work over one stream. When it opens a
   new one, the older ones end. The calls they took without an answer go to the new
   stream.
3. **A taken call is confirmed.** A Device answers each call it takes at once with an
   empty batch of replies (an ack). It sends the ack before it reads the call. A call
   without an answer for `ackMs` (`ACK_MS`, 15 000 ms) means a dead stream. That stream
   ends, and the call waits for the next one.
4. **A call outlives its stream.** The replies of a session that runs while the link
   drops go when the link is back.
5. **A call that cannot reply is aborted.** When the replies cannot reach the Host for
   `replyDeadlineMs` (`REPLY_DEADLINE_MS`, 10 minutes), the call stops. Nothing runs on
   a Device for a Walker that is gone.
6. **A call outlives its work server.** The calls and the link they reply over are
   `ServedCalls`. A `bun --hot` reload gives them to the next server
   (ADR 83). A session
   runs on through the reload, once.
7. **A Walker sends calls of runs only.** A Host that relays a Walker's call to a Device
   refuses a secret call with "A run does not move secrets." A secret call goes from
   the Home Host's own hub, never through `devices.call`.

## Consequences

- The ack stays the first thing a Device does with a call. A late ack makes the Host
  send the call again, and the call can be served twice.
- A client of `devices.work` opens one stream for each Device. A second stream ends the
  first.
- A secret call that passes through `devices.call` lets any Walker ask a Device to move
  a secret.

## Where

- `packages/devices/src/work/work-hub.ts`
- `packages/devices/src/work/work.ts`
- `packages/devices/src/relay/work-relay.ts`
