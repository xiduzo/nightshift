# 91. A public webhook proves its secret and learns nothing

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A schedule with `webhook` takes requests at `/hooks/<project id>/<schedule id>`. On a Host
that address is public. Anyone can send a request, so there is no actor. A sender must not
learn whether a schedule exists, and must not learn the secret from how long an answer takes.

## Decision

1. **The secret of the schedule is the check.** The sender proves that it knows the secret:
   GitHub's `X-Hub-Signature-256: sha256=<hmac of the body>`, else `Authorization: Bearer <secret>`.
2. **Both proofs compare in constant time.** `sameText` hashes both texts with SHA-256 and
   compares the digests with `timingSafeEqual`. A time that depends on where two texts differ
   would leak the secret.
3. **Every failure gets one answer, after the same work.** An unknown project, an unknown
   schedule, a schedule without a webhook, and a wrong or missing secret all answer `not-found`.
   For an unknown schedule the proof is still computed, so the answer takes as long.
4. **Nothing logs a secret or a body.** The event goes only to the run it starts, as its inputs,
   and to the Waits it wakes, as their data. The headers that carry a secret are left out.
5. **A refused webhook is never logged.** Anyone may send one, so a log of refusals could be
   flooded. The last few refusals of a schedule stay in memory (`createWebhookRefusals`), so the
   product can say why a webhook did nothing. An authenticated webhook is logged, accepted or
   filtered out.
6. **The proof is a pure computation.** The same request and secret always give the same answer.

## Consequences

- A change that answers an unknown schedule faster, or with another answer, tells a sender
  which schedules exist.
- A comparison with `===` in the proof breaks decision 2.
- A restart loses the refusals in memory. That is accepted.
- `receiveWebhook` never throws for a request: `not-found` and `refused` are answers.

## Where

- `packages/engine/src/schedules/domain/webhook-delivery.ts`
- `packages/engine/src/schedules/domain/webhook-proof.ts`
- `packages/engine/src/schedules/application/receive-webhook.ts`
