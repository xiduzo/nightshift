# 131. A call of a run never waits on a dead stream

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Host never dials a Device. A placed Device takes the calls of the runs its
Host walks over its own Link, as a stream, and sends the replies back.

A daemon that restarts, or a connection that dies without a close, can leave
its old stream open on the Host. A call that such a stream takes is never
served. The run then waits without end.

The link of a Device can also drop while a session runs, and a
`bun --hot` reload replaces the work server while a session runs.

## Decision

1. **The hub is in memory.** A Host that stops loses its calls. Its runs are
   recovered like any interrupted run.
2. **The newest stream wins.** A Device takes its work over one stream. When
   it opens a new one, the older ones end. The calls that they took, and
   that the Device has not answered, go to the new stream.
3. **A taken call is confirmed.** A Device answers each call it takes at
   once with an empty batch of replies (an ack). When a Device leaves a call
   without an answer for `ackMs` (`ACK_MS`, 15 000 ms), its stream is dead.
   That stream ends, and the call waits for the next one.
4. **The Device sends the ack before it reads the call.** A Host that hears
   no ack takes the stream for dead and sends the call again.
5. **A call outlives its stream.** The replies of a session that runs while
   the link drops go when the link is back.
6. **A call that cannot reply is aborted.** When the replies of a call
   cannot reach the Host for `replyDeadlineMs`, the call stops. The default
   is `REPLY_DEADLINE_MS`, 10 minutes. Nothing runs on a Device for a Walker
   that is gone.
7. **A call outlives its work server.** The calls and the link they reply
   over are `ServedCalls`. A `bun --hot` reload gives them to the next
   server. A session runs on through the reload, once, and its replies go
   over the new link.
8. **A Walker sends calls of runs only.** A Host that relays a Walker's call
   to a Device refuses a secret call with the error "A run does not move
   secrets." A secret call goes from the Home Host's own hub, never through
   `devices.call`.

## Consequences

- The ack must stay the first thing a Device does with a call. A late ack
  makes the Host send the call again, and the call can be served twice.
- A client of `devices.work` must open one stream for each Device. A second
  stream ends the first.
- A change that lets a secret call pass through `devices.call` lets any
  Walker ask a Device to move a secret.

## Where

- `packages/devices/src/work/work-hub.ts`
- `packages/devices/src/work/work.ts`
- `packages/devices/src/relay/work-relay.ts`
