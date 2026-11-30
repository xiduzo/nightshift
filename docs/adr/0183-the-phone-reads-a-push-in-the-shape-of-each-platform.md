# 183. The phone reads a push in the shape of each platform

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

iOS and Android do not give a push to the app in the same shape.

- The background task on iOS gets the Expo body as a JSON string
  (`dataString`) and as `body`. On Android it gets `dataString`. A test
  push may give the fields as they are.
- iOS reports the time of a shown notification in seconds since 1970. Android
  reports milliseconds.

## Decision

1. **`taskDataOf` reads the data in a fixed order.** It reads `dataString`
   as JSON first. Then it reads `body` when that is a record. Then it reads
   the fields as they are. So one function serves iOS, Android and a test push.
2. **A notification time below 10^11 is in seconds.** `shownAtMs` multiplies
   it by 1000. A larger number is already in milliseconds. The reason: 10^11
   milliseconds is before 1973, so no real notification time in milliseconds is
   below it.

## Consequences

- The rest of the app reads one shape of push data and one unit of time,
  milliseconds.
- A `dataString` that is not JSON does not fail the task. The function reads
  the other fields.
- A change in what Expo gives the task on a platform needs a change in
  `taskDataOf` only.

## Where

- `apps/mobile/src/features/notifications/push-data.ts`
