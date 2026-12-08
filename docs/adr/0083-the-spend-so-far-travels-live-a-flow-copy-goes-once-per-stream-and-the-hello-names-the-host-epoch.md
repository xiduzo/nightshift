# 83. The spend so far travels live, a flow copy goes once per stream, and the hello names the Host epoch

Status: accepted. Decided 2026-12-08 in the performance series (round 6, owner decisions D1,
D2 and D3). The three parts change the devices protocol together: version 8.

## Context

- A running agent session wrote a `SessionUsage` event about every 5 seconds. The event held
  the spend so far of the session. Only the latest one counted, but each one stayed in the
  log, went to the Host and every Device, and counted in each fold of the run. At one year
  of runs, the events were about one third of all events.
- A sync stream sent each run row with the text of its flow copies (ADR 82). Many runs share
  one flow, so a stream sent the same text again for each run. A session row sent an empty
  `prompt` field only for receivers of an older version.
- A Device ran the catch-up of its flow histories each time its link to a Host came online
  (round 4, F4). A short network break made it hold and compare every history again, also
  when the Host had not changed.

## Decision

1. **The spend so far is not an event.** The run log keeps the latest spend of each open
   session in memory (`RunLog.spend`) and lays it over the folded state of the run for each
   read: the run page, the run list, the budget, the metrics and the trace. A spend that is
   older than the one it has, or that comes after its session ended, is refused. The run bus
   tells each screen with `step-changed`.
2. **The end of a session keeps its spend.** `SessionEnded` holds the final usage and cost.
   When a stop or an interrupt closes a session, its end takes the spend so far.
3. **The spend travels on the sync wire, not in the log.** `RunRows.spends` holds the latest
   spend per session: `{spaceId, runId, stepId, sessionId, walkerId, spent: {usage, costUsd,
   costSource}, at}`. A stream sends a spend again only when it is newer. A spend wakes the
   push of its Walker and the streams of the other Devices. A Device that sends the spend of
   another Walker is refused. A receiver drops a spend that does not match its own row of the
   run (another Walker or another Space, as after a move it did not get yet): a spend never
   stops a batch. A receiver forgets the spend of another Walker after 30 minutes without
   news.
4. **A run row names its flows by key.** A run row on the wire has `flowHash` and
   `bodyFlowsHash` (SHA3-256 in hex). `RunRows.flows` holds `{hash, json}` for each copy
   that the stream did not send yet. A receiver checks that each key is the hash of its
   text, stores the copies, and reads a copy it does not get from its own table. When it
   does not have a copy, it refuses the batch (`MissingFlowCopyError`, `CONFLICT` on a
   push), and the sender starts its stream again with nothing marked as sent.
5. **A session row has no `prompt`.**
6. **The hello names the Host epoch.** `HostHello.epoch` is a new random id each time the
   Host process starts. A Device keeps, per link, the epoch and the Spaces of its last
   catch-up that finished: every history held and in step with the Host. When the link comes online with the same epoch and the same
   Spaces, the Device skips the catch-up.
7. **The Walker keeps the spend so far on its own disk.** The table `session_spend` holds one
   row per open session of the Walker: the latest spend at most every 60 s after the first
   one, and the latest spend when a step of its run starts or ends. The row goes when its
   session or its run ends. At the next start, the run log reads the rows back, so a session
   that a hard stop cut short ends with its last kept spend. The rows do not sync.
8. **The migration removes the old events.** It copies the database. Then it writes the
   last `SessionUsage` of each session into its `SessionEnded` when that end has no usage or
   no cost, removes every `SessionUsage` event, and logs the counts. The new table
   `walker_top` keeps the highest `walker_seq` of the removed events per Walker. A Walker
   numbers its next event after it, so a peer cursor never skips a new event.

## Consequences

- A Host, Device or phone of version 7 or older does not connect. It gets the one message
  to update Night Shift (ADR 45).
- A run bundle has the format version 12: it holds no `SessionUsage` event. The local
  database reads only the new shape.
- When Night Shift stops hard while a session runs, the session keeps its last kept spend.
  It loses at most the spend of the last 60 s. On the history of one year, the kept spends
  are 9% of the writes of the old events: one small row per session, not one event per 5 s.
- A Device that restarts runs the full catch-up again. So does a link to a Host that
  restarted, which can be a Host that came back from a backup.
- The numbers are in `docs/research/perf-2026-12.md`, round 6.

## When to look at this again

- The loss of up to 60 s of spend at a hard stop matters: keep the spend more often.
- A Host can change its data without a restart (a restore while it runs).
