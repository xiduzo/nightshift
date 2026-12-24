# 59. A public webhook proves its secret and learns nothing

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A schedule with `webhook` takes requests at `POST /hooks/<project id>/<schedule id>`. It is the
one address of the daemon that anyone may call without a session. On a Host that address is
public, so there is no actor. A sender must not learn whether a schedule exists, and must not
learn the secret from how long an answer takes. Templates and rules read the event of a webhook.

## Decision

The route of the daemon:

1. **The route does little before the engine decides.** It caps the body and hands the request
   to `Engine.webhook`.
2. **The body holds 1 MB at most** (`WEBHOOK_MAX_BYTES`). GitHub's bodies are far smaller. A
   larger body gets 413. The route leaves the rest of the body unread.
3. **It answers at once with 202, and the run starts after.** The work after the answer goes on
   in the background.
4. **No answer is cached.** Each one has `cache-control: no-store`.

The check of the engine:

5. **The secret of the schedule is the check.** The sender proves that it knows the secret:
   GitHub's `X-Hub-Signature-256: sha256=<hmac of the body>`, else `Authorization: Bearer <secret>`.
6. **Both proofs compare in constant time.** `sameText` hashes both texts with SHA-256 and
   compares the digests with `timingSafeEqual`.
7. **Every failure gets one answer, after the same work.** An unknown project, an unknown
   schedule, a schedule without a webhook, and a wrong or missing secret all answer `not-found`.
   The sender reads `Not found.` with 404. For an unknown schedule the proof is still computed,
   so the answer takes as long.
8. **The proof is a pure computation.** The same request and secret always give the same answer.

What stays:

9. **Nothing logs a secret, a body or a header.** The event goes only to the run it starts, as
   its inputs, and to the Waits it wakes, as their data. A failure of the work after the answer
   is logged without the request.
10. **The event of a webhook has no header with a secret or a session.** The event drops
    `authorization`, `proxy-authorization`, `cookie`, `x-hub-signature`,
    `x-hub-signature-256` and `x-gitlab-token`.
11. **A refused webhook is never logged.** Anyone may send one, so a log of refusals could be
    flooded. The last few refusals of a schedule stay in memory (`createWebhookRefusals`), so
    the product can say why a webhook did nothing. Only a webhook whose secret checked out
    leaves a fact: `accepted` or `filtered`.
12. **The fact of a signal says what it woke, and keeps one value of the request.** A
    webhook that sends a signal records the signal's name, its key, the number of runs it
    woke, and a count for each reason that a waiting run stayed asleep: another key, no rule
    that holds, another computer walks the run, the run stopped waiting, the wake failed. The
    key is the only value of the request that the log keeps, and the log keeps 200 characters
    of it at most. A longer key is cut to 199 characters and ends with `…`, so a reader sees
    that it was cut. The signal itself goes to the waiting runs with the whole key: only the
    record is cut. A key expression can read any part of the body, so without the bound an
    accepted webhook could write the whole body into the log. A Wait that listens keeps the
    same key in its own event. Added 2026-12-24.

## Consequences

- A change that answers an unknown schedule faster, or with another answer, tells a sender
  which schedules exist.
- A comparison with `===` in the proof leaks the secret through the time of the answer.
- The answer comes before the run starts, so it does not say how the start went.
- Do not add a log line that prints the request, also not for a failure.
- A new header that carries a secret must go on the list before a webhook of that kind is used.
- Checks that need the secret, the flow or the schedule belong in the engine, not in the route.
- A restart loses the refusals in memory. That is accepted.
- `receiveWebhook` never throws for a request: `not-found` and `refused` are answers.

## Where

- `packages/daemon/src/http/webhook.ts`
- `packages/engine/src/schedules/domain/webhook-delivery.ts`
- `packages/engine/src/schedules/domain/webhook-proof.ts`
- `packages/engine/src/schedules/application/receive-webhook.ts`
- `packages/engine/src/log/events/space-payloads.ts`
- `packages/flows/src/schedules/webhooks.ts`
