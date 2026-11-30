# 96. Pull request scores come from the webhooks GitHub sends anyway

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A run can open a pull request. Night Shift scores the run by what became of it: merged, closed
or reverted. A webhook schedule with `scorePullRequests` hands each event it takes to the
scorer. GitHub sends no event "reverted".

## Decision

1. **The scores read plain JSON from the webhook.** There is no GitHub client and no polling.
2. **A merge and a close come from the `pull_request` event.** Closed and merged gives
   `pr_merged`, with the sha of the merge commit as its label. Closed and not merged gives
   `pr_closed`. The run is the one whose metrics name the address of the pull request.
3. **A revert within 7 days of the merge gives `reverted_within_7d`.** Two facts tell it, both
   from events GitHub sends anyway:
   - a push to the default branch with a commit message `This reverts commit <sha>.`, which
     `git revert` writes, where the sha is the merge commit of a `pr_merged` score
   - a merged pull request whose body says `Reverts <owner>/<repo>#<n>`, which the Revert
     button of GitHub writes.
4. **A run gets each score once.** A webhook that is sent again changes nothing.
5. **Only the runs this computer walks get a score.** The Walker is the only writer of a run.
   In a Space with a Host, the Host walks the runs and takes the webhooks.
6. **The query narrows the runs with a `LIKE` pattern that is not lowered.** `LIKE` in SQLite
   ignores the case of ASCII letters, as the owner and repo names of GitHub do. The query only
   narrows down. The metrics of the run decide.

## Consequences

- A revert with another commit message or another body gets no score.
- A run that another Device walks gets no score from a webhook that arrives here.
- A move to a database whose `LIKE` reads case needs a new pattern.
- Decision 3 can go when GitHub sends an event for a revert.

## Where

- `packages/engine/src/scores/pull-request-scores.ts`
