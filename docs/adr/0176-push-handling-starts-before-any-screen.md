# 176. Push handling starts before any screen

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

iOS and Android can start the phone app in the background for a push. No
screen renders then. The background task of the push must be defined by that
moment, or the operating system finds no task to run.

iOS also keeps the notification response that started the app. That response
comes before the app adds its listener, so the listener never gets it.

## Decision

1. **The root layout starts the push handling in its module scope.** It calls
   `startPushHandling` before any screen renders. The reason: the task must be
   defined when iOS or Android starts the app for a push in the background.
2. **`startPushHandling` runs once.** A second call does nothing. It defines
   the task, registers it, defines the notification categories and adds the
   listeners.
3. **The app reads the last notification response at start.** The reason: iOS
   keeps the response that started the app from before the listener exists.

## Consequences

- The call must stay in the module scope of `_layout.tsx`. A call in a
  component or an effect is too late for a push in the background.
- The code that `startPushHandling` reaches cannot depend on a screen.
- Without the read of the last response, a button that started the app on iOS
  gives no answer.

## Where

- `apps/mobile/src/app/_layout.tsx`
- `apps/mobile/src/features/notifications/background.ts`
