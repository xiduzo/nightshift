# 146. A webhook address does little and tells little

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A schedule can start on a webhook: `POST /hooks/<project id>/<schedule id>`. It is the
one address of the daemon that anyone may call without a session. The sender proves
itself with the secret of the schedule, in the body or in a header.

## Decision

1. **The route does little before the engine decides.** It caps the body and hands the
   request to `Engine.webhook`.
2. **The body holds 1 MB at most** (`WEBHOOK_MAX_BYTES`). GitHub's bodies are far
   smaller. A larger body gets 413. The route leaves the rest of the body unread.
3. **It answers at once with 202, and the run starts after.** The work after the answer
   goes on in the background.
4. **It never logs the body or a header.** They may hold the secret. A failure of the
   work after the answer is logged without the request.
5. **A refusal before the secret checked out never says whether the schedule exists.**
   The sender reads `Not found.` with 404 in each such case.
6. **No answer is cached.** Each one has `cache-control: no-store`.

## Consequences

- A sender cannot learn from the answers which schedules exist.
- The answer comes before the run starts, so it does not say how the start went.
- Do not add a log line that prints the request, also not for a failure.
- Checks that need the secret, the flow or the schedule belong in the engine, not in
  the route.

## Where

- `packages/daemon/src/http/webhook.ts`
