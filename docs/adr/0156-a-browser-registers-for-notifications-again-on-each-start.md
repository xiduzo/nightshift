# 156. A browser registers for notifications again on each start

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The web app shows notifications in the browser and by Web Push. A push service may renew
the subscription of a browser. An iPad asks for the desktop site: it says that it is a Mac
with touch. iOS gives notifications only to a site on the Home Screen. Some browsers allow
notifications only from a service worker.

## Decision

1. **A browser registers its subscription again on each start.** The push service may have
   renewed it, and Night Shift sees that the browser is in use. A browser that the person
   removed on another screen stops its subscription instead.
2. **An iPad is `MacIntel` with more than one touch point.** `homeScreenNeeded` reads the
   user agent for iPhone, iPad and iPod, and also takes platform `MacIntel` with
   `maxTouchPoints` above 1.
3. **A notification goes through the service worker when one runs.** Else the page makes it
   with the `Notification` constructor. A browser that refuses the constructor shows
   nothing, and the page does not fail.

## Consequences

- A subscription that the push service renewed reaches Night Shift at the next start of the
  browser.
- A browser removed from the list of screens does not come back by itself.
- A Mac that reports more than one touch point counts as an iPad.

## Where

- `apps/web/src/features/notifications/use-notification-stream.ts`
- `apps/web/src/features/notifications/browser.ts`
