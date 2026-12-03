# 78. A run keeps the facts of its energy, and an estimate is computed when it is read

Status: accepted. Decided 2026-12-03 by the owner (PD 55, PD 56). ADR 79 changes item 4.

## Context

Energy comes in three kinds: measured, reported and an estimate (PD 56). An estimate is the
tokens of a step times an average that the person can change. A change of an average must
change the history too (PD 56, item 6).

The cleaner hour of a run depends on a forecast that changes after the run (ADR 77). The
log of a run is its state (ADR 55).

The tokens of each session are in the log already (`AgentUsage` in the session events).
Cost settles in the same place, as reported or estimated.

## Decision

1. **The log keeps facts, never an estimate.** A run keeps the tokens of each session, the
   measured energy of a step and the reported energy of a request. It never keeps an
   estimated Wh.
2. **The start of a run keeps its hour.** The event that starts a run names the country,
   the forecast share and whether the hour was cleaner, or that it was not known. A later
   forecast never changes it.
3. **An estimate is computed when it is read.** The dashboard and the Spend page compute
   it from the tokens and the figures that hold now. One pure function in the engine does
   it, the same one for each screen.
4. **A measured figure belongs to the computer that measured it.** The event names the
   Device and the time span. Night Shift does not split it between runs that overlap: such
   a step is "not known".
5. **The figures of the estimate are settings of the computer that shows them.** The
   averages per size and the input ratios are one setting, `energyFigures`. Night Shift has
   no settings of a Space, so the Host shows the estimates with the figures of the Host.

## Consequences

- A change of an average moves every estimate, old and new, at once. A grade in the
  profile picker moves with it.
- A screen does a little more work: it multiplies tokens it already reads.
- A run on an old build has no hour fact. It shows "not known" for cleaner hours. Its
  energy estimate still works, because its tokens are in the log.
- An export of a run carries tokens and facts, not an energy figure. A reader computes
  the estimate with the same figures.
- The run metrics carry the tokens of each model, so a screen can pick the size of each.
- A run with tokens of a model without a size has no estimate: it is not known.
- Two computers with other figures show other estimates of the same run.

## When to look at this again

- A provider reports energy for most requests. Then the reported figure is the common case.
- The computation of estimates makes the dashboard slow.
- A person wants to keep the estimate of the day, with the figures of that day.
