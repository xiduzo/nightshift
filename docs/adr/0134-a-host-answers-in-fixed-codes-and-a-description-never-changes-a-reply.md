# 134. A Host answers in fixed codes, and a description never changes a reply

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Device reads the code of a Host's error to decide what to do. On an
UNAUTHORIZED it deletes its key (ADR 45). So a wrong code can end a link
that is good.

The procedures of the Host have output schemas, for OpenAPI. oRPC sends the
value that an output schema returns. A zod object drops the keys it does not
name. So a schema that is behind the handler removes data from a reply
without a sign.

The web client keeps a stream out of a batch of calls. It knows a stream by
the shape of its handler.

## Decision

1. **The errors of a Host have fixed codes.** `readable` maps each error:
   - An `ORPCError` passes on as it is.
   - A `HostUnreachableError` is HOST_UNREACHABLE (503).
   - Any other `Refusal` is a BAD_REQUEST, with its words, its kind, and its
     code when the Device finds it by its class. A not-found is one of them.
   - Any other error is INTERNAL_SERVER_ERROR with plain words. The details
     go to the Host's log.
2. **Three codes have one meaning each.** UNAUTHORIZED only ever means the
   key. FORBIDDEN means a permission of the key, or a role that does not
   allow the call. NOT_FOUND means a Host too old to serve the procedure.
3. **A Host that is off is not an UNAUTHORIZED.** When "Be a Host" is off,
   the Host refuses with `NOT_A_HOST`, a refusal of the kind `unavailable`.
   The Device keeps its key and tries again later.
4. **An output schema describes a reply and never changes it.** A
   `described` schema checks the reply and sends the handler's own value.
   The API does the same.
5. **A reply that does not match is logged, not refused.** A Host never
   breaks the link of a Device over a description.
6. **The handler of a stream yields.** It is a generator function. The web
   client reads that shape to keep a stream out of a batch.

## Consequences

- A new refusal of a Host must not use UNAUTHORIZED, FORBIDDEN or NOT_FOUND
  for another meaning. A Device acts on them.
- A plain zod schema as the output of a Host procedure drops unnamed keys.
  Use `described`.
- A mismatch shows only as a warning in the Host's log. The tests of the
  in-memory Host fail on it.
- A stream handler that returns an iterator from a plain function goes into
  a batch on the web client.

## Where

- `packages/devices/src/devices/host/adapters/in/readable.ts`
- `packages/devices/src/contract/procedure/host-procedure.ts`
- `packages/devices/src/contract/procedure/described.ts`
- `packages/devices/src/devices/host/adapters/in/host-router.ts`
