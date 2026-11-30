# 78. The router is the wire format, its codes are fixed, and a schema only describes a reply

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The API is one oRPC router, made from the procedures of each domain. The web app, the phone,
OpenAPI and the paired Devices all go through it. A Host has a router of its own for its
Devices.

- A Device reads the code of a Host's error to decide what to do. On an UNAUTHORIZED it
  deletes its key (ADR 45). A wrong code can end a link that is good.
- The procedures have output schemas, for OpenAPI and agent tools. oRPC sends the value that
  an output schema returns, and a zod object drops the keys it does not name. A schema that is
  behind the handler removes data from a reply without a sign.
- The middleware of a streaming procedure returns when the stream starts. It cannot catch an
  error that comes later.
- A batch of the oRPC batch link carries no stream.
- A Host of an older version does not have a newer procedure. It answers a plain 404 that is
  not an oRPC error. The client keeps that raw response as `data` on the error. A redeploy
  brings the Host up to date.
- A procedure can also refuse with NOT_FOUND itself, for example "This learning no longer
  waits". That is an oRPC error without the raw response.

## Decision

The wire:

1. **The keys and the nesting of the router are the wire format** (`/rpc/runs/list`). A rename
   of a key is a change of the API. So the procedure of the knowledge Map keeps its older
   name, `graph`.

The codes:

2. **The errors of a Host have fixed codes.** `readable` maps each error:
   - An `ORPCError` passes on as it is.
   - A `HostUnreachableError` is HOST_UNREACHABLE (503).
   - Any other `Refusal` is a BAD_REQUEST, with its words, its kind, and its code when the
     Device finds it by its class. A not-found is one of them.
   - Any other error is INTERNAL_SERVER_ERROR with plain words. The details go to the Host's
     log.
3. **Three codes have one meaning each.** UNAUTHORIZED only ever means the key. FORBIDDEN means
   a permission of the key, or a role that does not allow the call. NOT_FOUND means a Host too
   old to serve the procedure.
4. **A Host that is off is not an UNAUTHORIZED.** When "Be a Host" is off, the Host refuses
   with `NOT_A_HOST`, a refusal of the kind `unavailable`. The Device keeps its key and tries
   again later.
5. **A plain 404 means a Host that lacks the procedure.** `isMissingOnHost` is true only for an
   oRPC error that is not defined, has status 404, and has `data` with status 404. The person
   then reads that the Host is older.
6. **A Host sends a refusal with its kind, never as a bare NOT_FOUND.** A phone that is not the
   Person's is a refusal (`not-found`). The API answers it with 404. The Host of a Device sends
   it as a refusal with its kind.

The schemas:

7. **An output schema describes a reply and never changes it.** `output` and `described` check
   the reply with its schema and send the value of the handler, unchanged.
8. **A reply that does not match its schema is logged, not refused.** An error in a
   description must not break a page or the link of a Device. The tests check the schemas
   against real replies, and the tests of the in-memory Host fail on a mismatch. `exact` checks
   the schemas against the domain types when the code compiles.

The streams:

9. **A streaming handler reports its own errors.** `streamed` sends an error of the stream
   through `readable` as it happens. The body gets a `signal` that ends when the client goes
   away or when the stream ends. What the body watches stops then.
10. **A streaming procedure opens what it streams before the stream starts.** `open` runs
    first. Its refusal is the error of the call (a run that is not the Person's is a 404), not
    a stream that ends in an error.
11. **A streaming procedure goes in its own request.** The client lists the procedures that
    stream (`STREAMING_PROCEDURES`) and keeps them out of the batch.
12. **The handler of a stream of a Host yields.** It is a generator function. The web client
    reads that shape to keep a stream out of a batch.

## Consequences

- A new refusal of a Host does not use UNAUTHORIZED, FORBIDDEN or NOT_FOUND for another
  meaning. A Device acts on them.
- A procedure that a Device calls on its Host must never answer a bare NOT_FOUND for something
  that is gone. The Device would tell the person to update the Host.
- A wrong output schema gives a warning in the log and a wrong API description. It never
  removes a key from a reply. A plain zod schema as the output of a Host procedure does. Use
  `described`.
- A new procedure that streams must be on the list of the client. In a batch its stream does
  not arrive.
- A stream handler that returns an iterator from a plain function goes into a batch on the web
  client.
- Point 5 rests on the client keeping the raw 404 response as `data`. A change of that behavior
  in oRPC breaks it.
- ADR 45 holds the version check of a Device and its Host. Points 5 and 6 cover the apps and a
  procedure that one Host lacks.

## Where

- `packages/api/src/router.ts`
- `packages/api/src/output.ts`
- `packages/api/src/procedures.ts`
- `packages/api/src/knowledge/map.ts`
- `packages/api/src/devices/phones.ts`
- `packages/client/src/api/client.ts`
- `packages/client/src/api/refusals.ts`
- `packages/devices/src/devices/host/adapters/in/readable.ts`
- `packages/devices/src/devices/host/adapters/in/host-router.ts`
- `packages/devices/src/contract/procedure/host-procedure.ts`
- `packages/devices/src/contract/procedure/described.ts`
