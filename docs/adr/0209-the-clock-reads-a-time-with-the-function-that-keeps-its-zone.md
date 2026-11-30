# 209. The clock reads a time with the function that keeps its zone

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The time package is the one place that reads and writes times. It uses
date-fns, `TZDate` and Croner. Three functions of those libraries do not
do what their names suggest:

- date-fns `parseISO` treats a date with no zone as local, also a
  date-only day.
- date-fns `getSeconds` ignores the zone.
- Croner strips the milliseconds of a reference time, and it excludes the
  reference time itself from the previous runs.

## Decision

1. **`parseInstant` uses `Date.parse`, not `parseISO`.** A `Z` or an offset
   is that instant. A time with no zone is the clock of this machine. The
   wire keeps the reading of `Date.parse`.
2. **`wall` reads the seconds from a `TZDate`.** Every other field comes
   from date-fns with the zone. `getSeconds` of date-fns ignores the zone,
   so `new TZDate(at, timeZone).getSeconds()` reads the seconds.
3. **`latestCronTime` asks Croner for the previous run from one second
   later.** It passes `at + 1000` as the reference. So `at` itself counts
   when it is a time of the cron line. A result after `at` gives null.

## Consequences

- A change to `parseISO` changes the instant of a text that the two read
  differently, such as a date-only day.
- Point 2 can go when `getSeconds` of date-fns reads the zone.
- Without the second in point 3, a schedule that is due at exactly `at`
  reads as not due. Point 3 can go when Croner includes the reference time.

## Where

- `packages/time/src/clock.ts`
- `packages/time/src/cron.ts`
