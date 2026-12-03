# 77. The grid forecast comes from Energy-Charts, through a cache that outlives a restart

Status: accepted. Decided 2026-12-03 by the owner (PD 55, PD 58).

## Context

Night Shift shows cleaner hours and can wait for one (PD 55, PD 58). For that it needs
the forecast share of renewable power, per hour, for the country of each computer.

The research (`docs/research/energy-metric-2026-12.md`, section 4) tested the Energy-Charts
API of Fraunhofer ISE. It is free, needs no key, has one value per 15 minutes and covers
Europe. Its licence is CC BY 4.0. Its responses carry no cache headers.

- `ren_share_forecast` without the `v2` prefix works. The `v2` path returned a 500.
- `v2/signal` gives the share and a traffic light.
- Past values can differ from the forecast. Future values are the same in both.
- The next day is not always there in the morning.

A daemon restarts often: an update, a sleep of the Mac, a `--hot` reload in dev. Each
Device and the Host ask for the same few days of one or two countries.

## Decision

1. **Energy-Charts is the one source of the grid forecast.** No other provider, and no key.
2. **The engine owns the forecast as one slice.** Its domain holds the cleaner-hour rule
   and the pick of an hour in a wait. Its adapter calls Energy-Charts. A use case reads the
   forecast through a port, so a test uses a fake.
3. **The cache is `@tanstack/query-core`, the version the repository already installs.**
   The key is the zone, the kind and the day. A past day never goes stale. Today goes stale
   after 15 minutes. A day in the future goes stale after 60 minutes, so the next day
   appears when Energy-Charts publishes it.
4. **The cache is written to the data folder and read at the start.** `dehydrate` writes
   it after a fetch, `hydrate` reads it when the daemon starts. A restart then costs no
   network call for a day it already has.
5. **No forecast is a normal answer.** A failed call, a country outside Europe or a day
   with too few hours gives "not known". The caller decides what that means: a schedule
   starts at its time, a screen shows "not known".
6. **The computer that starts a run asks for its own country.** No forecast is copied to
   or from a peer.

## Consequences

- The engine gets a dependency on `@tanstack/query-core`. The web app already uses the
  same library through React Query.
- A Device off the network still has the days in its cache. A new day is "not known" until
  a call works.
- Each Device of a Space makes its own calls. For a few countries and a few calls a day,
  that is fine.
- Each screen that shows the data names Energy-Charts.

## When to look at this again

- Energy-Charts changes its paths, its licence or its limits.
- A person outside Europe wants cleaner hours. Electricity Maps covers more countries, but
  needs a key.
- A provider reports the grid zone of a model, and a run on that model can use it.
- The past values of a day differ enough from the forecast that a recorded fact looks
  wrong to a person.
