# 202. Insights builds its SQL only from names of the registry

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The Insights package reads the usage events
([ADR 11](0011-night-shift-sends-anonymous-usage-by-default.md)) with views
in Postgres. A view reads an attribute by its name in the JSON of an event.
The view text is built with `sql.raw`, which escapes nothing. A value of a
request in that text would let a caller write SQL.

The ladder view answers where the work landed (Q31), per ladder and rung.
The table `usage_fact` has a fixed set of columns.

## Decision

1. **A SQL string literal holds only a value of the registry.** `lit`,
   `eventIs` and the JSON key functions take a name that the registry
   defines, never a value of a request. Each one checks the value against a
   pattern of word characters and dots (and a hyphen for `lit`) and throws
   on any other.
2. **A raw column name is one this package chose.** `ident` takes only
   lower-case letters and underscores. It never takes a value of a request.
3. **The ladder view reads `usage_event` itself.** So `usage_fact` keeps
   its columns. The view reads the step ends that carry a rung. A newer
   build sends one on the step a climb landed on. Older step ends have none
   and do not count. A row whose `rung` is null holds the whole ladder.
4. **`decided` counts some Decisions that no decider picked.** It counts
   the Decisions that say whether a decider was not sure enough, except
   those a rule made. A Decision by a model that has no cascade counts
   too, and so does a climb from a rule to a person. A step end does not
   say whether a decider picked.

## Consequences

- A view that needs a value of a request must pass it as a parameter, not
  through these functions.
- A registry name with another character fails when the view is built, not
  when it is read.
- `decided` is an upper count. A reader of `unsure` over `decided` must
  know that `decided` holds more than the Decisions of a decider.
- Point 4 can go when a step end says whether a decider picked.

## Where

- `packages/insights/src/schema/keys.ts`
- `packages/insights/src/schema/ladder.ts`
