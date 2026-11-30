# 136. A partial Host client of a test has no then

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

`partialHostClient` is a Host for a test that needs a few procedures. It is
a `Proxy`: each name gives a group, and each procedure that the test did not
give rejects. So every property exists, `then` too.

A promise that resolves to a value with a `then` function takes that value
for a promise and waits on it. A test that returns this client from an
`async` function would then never get it.

## Decision

The proxy answers `undefined` for the name `then`. A promise that resolves
to the client does not take it for a promise.

## Consequences

- The guard must stay while the client is a `Proxy` that answers every name.
- A Host contract with a group named `then` cannot use this client.

## Where

- `packages/devices/src/testing/partial-host-client.ts`
