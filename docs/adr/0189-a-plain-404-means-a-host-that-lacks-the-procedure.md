# 189. A plain 404 means a Host that lacks the procedure

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A client can call a Host that is a Night Shift of an older version. That Host
does not have a newer procedure at all. It answers a plain 404 that is not an
oRPC error. The client keeps that raw response as `data` on the error. A
redeploy brings the Host up to date.

A procedure can also refuse with NOT_FOUND itself, for example "This learning no
longer waits". That is an oRPC error without the raw response.

A Device reads a NOT_FOUND from its Host as a Host that does not know the
procedure.

## Decision

1. **The client tells the two apart by the raw response.** `isMissingOnHost` is
   true only for an oRPC error that is not defined, has status 404, and has
   `data` with status 404. The person then reads that the Host is older.
2. **A Host sends a refusal with its kind, never as a NOT_FOUND.** Example: a
   phone that is not the Person's is a refusal (`not-found`). The API answers it
   with 404. The Host of a Device sends it as a refusal with its kind.

## Consequences

- A procedure that a Device calls on its Host must never answer a bare
  NOT_FOUND for something that is gone. The Device would tell the person to
  update the Host.
- The check rests on the client keeping the raw 404 response as `data`. A change
  of that behavior in oRPC breaks it.
- ADR 45 holds the version check of a Device and its Host. This decision covers
  the apps and a procedure that one Host lacks.

## Where

- `packages/client/src/api/refusals.ts`
- `packages/api/src/devices/phones.ts`
