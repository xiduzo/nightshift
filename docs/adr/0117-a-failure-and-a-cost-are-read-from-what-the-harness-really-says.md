# 117. A failure and a cost are read from what the harness really says

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The engine waits out a usage limit and tries again after a network failure. It needs the
right kind of failure, and it needs the cost of a session. The harnesses do not report
these in one way:

- Some ACP agents report a failure as message text and then end the turn normally.
  Copilot says "Error: You have exceeded your monthly quota".
- The prompt response of an ACP agent has tokens but no cost.
- The secondary rate limit of GitHub says "rate limit", but it is a short wait.
- Claude Code reports reset times in epoch seconds.
- Some harnesses report an end usage that covers only part of the session, for example its
  last model call.
- `updatePrices` of `genai-prices` hands over its setter one time per process.

## Decision

1. **Failure text in an ACP message fails the session.** A message that starts with
   `Error:` sets the result error. The engine then waits out a usage limit, and does not
   count a pass.
2. **The last `usage_update` is the cost of an ACP session.** A `usage_update` with a cost
   in US dollars is what the session spent so far. The last one is also the cost at the
   end.
3. **A secondary rate limit is `network`, not `usage-limit`.** A usage limit, a primary
   rate limit, a 429 or a quota is `usage-limit`, also when the text names the network.
4. **A reset time below 1e12 is in seconds.** `toEpochMs` multiplies it by 1000.
   Milliseconds pass unchanged.
5. **A running total never goes down.** `settleUsage` takes the end usage of the harness
   when its input and output tokens cover the running total. The reported cost is truer
   than an estimate from tokens. Otherwise the larger token counts and the larger cost win.
6. **The price setter is kept in one module variable.** `priceHooks` asks `updatePrices`
   once and keeps the URL and the setter for the process.

## Consequences

- A step on Copilot that hits its quota waits and continues later. Without point 1 it
  passes with an error as its answer.
- An ACP agent that reports a cost in another currency gives no cost.
- A harness that reports reset times in another unit needs its own reading.
- A second call of `updatePrices` for the setter does not work. Code that needs the setter
  must use `priceHooks`.
- Point 1 can go when the agents fail the turn themselves.

## Where

- `packages/agents/src/harness-drivers/acp/harness.ts`
- `packages/agents/src/session/failure.ts`
- `packages/agents/src/session/raw-value.ts`
- `packages/agents/src/assistant/sessions/domain/session.ts`
- `packages/agents/src/pricing/pricing.ts`
