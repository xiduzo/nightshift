# 82. A run points to one stored copy of each distinct flow

Status: accepted. Decided 2026-12-06 in the performance series (round 4, cards U1-3 and U1-5).

## Context

A run keeps a copy of the flow it walks and of the flows it calls, so that a later edit of
the flow does not change the run. Each `run` row held both copies as JSON text. A flow does
not change between most runs: on a real install, 582 runs held 77 distinct flows and 22
distinct sets of called flows. The copies were about 95% of the `run` table and about one
third of the database file after the retention of 180 days. Each copy also made the overflow
pages of a run row, a backup and a `VACUUM` larger.

`agent_session.prompt` held the prompt of a session. The `SessionStarted` event of the same
session holds the same prompt, and no code read the column.

## Decision

1. **A flow copy is stored once.** The table `flow_copy` holds the JSON text of a flow copy,
   keyed by the SHA3-256 of the text in hex. A run keeps `flow_hash` and `body_flows_hash`,
   both foreign keys to `flow_copy`. Two runs with the same text point to the same row.
2. **The run row of the engine does not change.** `selectRunRows` joins the two copies, so a
   `RunRow` still has `flow` and `bodyFlows` as text. The run page, recovery, a resume, Each
   and subflows read the same text as before.
3. **One writer shape.** A new run, a run that arrives by sync and a run bundle write their
   copies with `runRowInserts`, in the same batch as the run row. The insert of a copy that
   exists does nothing.
4. **Retention removes a copy when no run points to it,** in the same batch that forgets the
   runs.
5. **The sync wire does not change.** A sender reads the copies and sends `flow` and
   `bodyFlows` as text in the run row, as before. A receiver stores them by their key. A
   session row on the wire keeps its `prompt` field, and a sender sends it empty: a receiver
   of an older version needs the field and accepts an empty text. A receiver does not store
   it.
6. **The migration moves the text.** It computes the keys in SQL (`sha3` of libsql), fills
   `flow_copy`, makes the `run` table again with the keys, and drops `agent_session.prompt`.
   It logs the counts of runs, stored copies and dropped prompts. It copies the database first
   only when a prompt is not in the `SessionStarted` event of its session.

## Consequences

- After one year of runs and the retention of 180 days, the database file goes from about
  173 MB to about 117 MB. The `run` table goes from about 53 MB to about 2 MB. Without
  retention, one year goes from about 627 MB to about 410 MB.
- A read of a whole run row does two lookups more, on the primary key of `flow_copy`.
- The key of a copy is the hash of its exact text. Two texts of the same flow with another
  key order are two copies.
- A run bundle has the format version 11: it holds `flow_copy`, and its `agent_session` has
  no `prompt`.
- The sync still sends each distinct run row once per stream with its copies. To send a copy
  once per stream by its key needs a change of the devices protocol.

## When to look at this again

- The devices protocol changes: a session row can lose `prompt`, and a run row can name its
  copies by key.
- A reader needs a flow copy without its run row.
