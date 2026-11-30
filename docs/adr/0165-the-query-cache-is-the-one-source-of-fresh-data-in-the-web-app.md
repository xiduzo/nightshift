# 165. The query cache is the one source of fresh data in the web app

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The web app reads the server through TanStack Query, on one cache. The router can also keep
loaded data with its own stale time. Each web vertical owns its `queries.ts`, and no two
verticals may import each other. The devices vertical imports agents, and the runs vertical
imports gates. A check of one of Night Shift's own agents asks a model a real question, so it
costs a little.

## Decision

1. **The router keeps no data.** `defaultPreloadStaleTime` is 0. TanStack Query decides when
   data is stale. Pointing at a link still loads its page and starts its data.
2. **A vertical builds the query factory that it cannot import.** The agents vertical builds
   the factory of the Offers (`createOfferQueries`), because devices imports agents. The
   gates vertical builds the factory of the runs (`createRunQueries`), because runs imports
   gates. Each factory is on the same cache, so both verticals read the same data.
3. **The check of an agent asks only when the person starts it.** The query is not enabled,
   never goes stale, is never collected and does not retry. The person's start runs it with
   `fetchQuery`. The result stays while the app is open, so each place that shows it reads
   the same one.
4. **A save of who answers reads the newest record from the cache.** It does not read the
   record of the last render. A pick right after another pick then keeps the first one.

## Consequences

- A stale time on the router gives two clocks for one piece of data. Keep it at 0.
- An import of the devices vertical in agents, or of runs in gates, closes a cycle. The check
  of the verticals refuses it.
- An enabled check query asks a model on each page that shows the check, and costs money.
- A save from the render's record loses the first of two quick picks.

## Where

- `apps/web/src/router.tsx`
- `apps/web/src/features/agents/queries.ts`
- `apps/web/src/features/gates/queries.ts`
- `apps/web/src/features/settings/builtin/builtin-agents.tsx`
