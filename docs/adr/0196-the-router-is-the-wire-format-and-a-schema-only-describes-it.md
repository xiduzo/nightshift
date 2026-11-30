# 196. The router is the wire format, and a schema only describes it

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The API is one oRPC router, made from the procedures of each domain. The web
app, OpenAPI and the paired Devices all go through it. Four facts of oRPC, zod
and TypeScript shape it:

- oRPC sends the value that an output schema returns. A zod object drops the
  keys it does not name. So a schema with a gap would remove data from a reply.
- In one object with all the routes, the type of the router grows past what the
  compiler writes out (TS7056).
- The middleware of a streaming procedure returns when the stream starts. It
  cannot catch an error that comes later.
- A batch of the oRPC batch link carries no stream.

## Decision

1. **The keys and the nesting of the router are the wire format**
   (`/rpc/runs/list`). A rename of a key is a change of the API.
2. **The router is made of separate consts**: `peerRoutes`, `workRoutes` and
   `configRoutes`. Each keeps the type small enough for the compiler (TS7056).
3. **An output schema describes a reply and never changes it.** `output` checks
   the reply with its schema and sends the value of the handler, unchanged.
4. **A reply that does not match its schema is logged, not refused.** A schema
   is the description of the API (OpenAPI, agent tools). An error in it must not
   break a page. The tests check the schemas against real replies, and `exact`
   checks them against the domain types when the code compiles.
5. **The type that compares a schema with a domain type stops at eight levels.**
   `Flat` flattens intersections eight levels deep. A recursive type (JSON) ends
   there.
6. **A streaming handler reports its own errors.** `streamed` sends an error of
   the stream through `readable` as it happens. The body gets a `signal` that
   ends when the client goes away or when the stream ends. What the body watches
   stops then.
7. **A streaming procedure goes in its own request.** The client lists the
   procedures that stream (`STREAMING_PROCEDURES`) and keeps them out of the
   batch.

## Consequences

- A wrong output schema gives a warning in the log and a wrong API description.
  It never removes a key from a reply.
- A new procedure that streams must be on the list of the client. In a batch its
  stream does not arrive.
- A new group of routes goes in one of the consts, or in a new one. One object
  with all routes fails with TS7056.
- Point 2 can go when the compiler writes out the type of one object.

## Where

- `packages/api/src/router.ts`
- `packages/api/src/output.ts`
- `packages/api/src/procedures.ts`
- `packages/client/src/api/client.ts`
