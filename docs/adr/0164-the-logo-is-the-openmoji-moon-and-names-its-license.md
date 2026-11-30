# 164. The logo is the OpenMoji moon and names its license

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The Night Shift mark is the moon in its phase of tonight, from the new moon to the waning
crescent. The drawings of the phases are from OpenMoji (https://openmoji.org). Their license
is CC BY-SA 4.0, which asks for attribution.

## Decision

The logo uses the OpenMoji moon phases. The source names OpenMoji, its address and the
license CC BY-SA 4.0 beside the drawings.

## Consequences

- The comment in the source was the only attribution there. Now that comments go, this
  record carries it. The attribution must stay in a place that ships with the repository.
- Another drawing of a phase must come from OpenMoji, or bring its own license here.

## Where

- `apps/web/src/shared/page/logo.tsx`
