# 80. The list facts of a run are stored derived data that the run log writes with each event

Status: accepted. Decided 2026-12-04 in the performance series (cards A1 to A7).

## Context

The run lists, the Needs-you inbox, the project list and the dashboards show a status, the
last activity, the open Gates, the cost and the steps of each run. Night Shift found those
facts with a fold of the whole log of each run. A read of one page folded every run of the
Space, and the run log kept every fold in memory. After one year of runs, the first read
took about 2 seconds, and the process kept more than 1 GB.

The run log is the one writer of the events of this computer. It also takes in the events
that the exchange copies from other Devices and Hosts.

## Decision

1. **The log is the source of truth.** The table `run_facts` holds, for each run, the
   facts that the list views read: the status, the last activity, the end of a sleep, the
   test mark, the count of steps and sessions that have not ended, and the summary facts as
   JSON (`listedFacts`: `runFacts` of the run state, with its calls given as subflows). It is
   derived data. Code can make it again from the events. The start of the engine reads the
   status and the open count to find the runs that recovery and the lease keeper must fold.
2. **The run log writes them, in the same transaction as the event.** An append and an
   ingest fold the new events into the run state, and put the new facts in the database batch
   of the events. One run takes one write at a time, so two writers of a run do not lose an
   update. An event of no run changes no facts.
3. **Sync keeps them right.** An ingest drops the events that are already stored before it
   folds. When the batch still skips an event, the run log folds the run again from the
   database and writes its facts. A walker adoption and a Space move do not change a value
   in the facts. The delete of a run deletes its facts (`ON DELETE CASCADE`).
4. **A start fills what is missing.** At the start of the engine, the run log folds each run
   that has no facts, or facts of an older `LIST_FACTS_VERSION`, and logs the count. A list
   reader waits for that fill. A change to the shape of the facts raises the version.
5. **Readers read only the stored facts.** A list view selects the columns it needs. It
   filters and sorts on the status and the last activity in SQL, and does not read the
   `flow` column. A run without events reads as an interrupted run.
6. **The run log keeps a bounded cache.** The events, the fold and the derived values of a
   run are one entry. The run log drops them together: an ended run when the idle events pass
   20,000, an open run never, and never the run that a reader asked for last.

## Consequences

- The list reads are no longer O(all events). After one year of runs, a page of runs with
  a status filter takes a few milliseconds instead of about 2 seconds.
- An append does more work: one fold of the new event and one more row in its batch.
- The first start after the update folds every run once. After one year of runs, that
  takes a few seconds.
- A change to `runFacts` or to `listedFacts` must raise `LIST_FACTS_VERSION`, or the lists
  show facts of the old shape until the run gets its next event.
- Code that writes events without the run log, such as a migration, leaves no facts. The
  fill writes them at the next start. The test helper that writes an event without the run
  log writes its facts too.
- The devices protocol does not change. Each Replica derives its own facts from the events
  it has.

## When to look at this again

- A list view needs a fact that is not in `run_facts`.
- Another writer of the `event` table appears outside the run log.
