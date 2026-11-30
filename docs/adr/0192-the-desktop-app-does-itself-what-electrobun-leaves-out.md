# 192. The desktop app does itself what Electrobun leaves out

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The desktop app is built on Electrobun. Electrobun does not do some things that a
person expects of an app:

- The webview takes Cmd+C, Cmd+V and Cmd+Z only through menu roles.
- Electrobun does not open a new window for a link. It reports `new-window-open`
  and drops the link.
- Electrobun saves a download to the Downloads folder, without a word on screen.
- Electrobun has no call that sets the Dock icon of the running app.
- The Updater reads the feed from the bundled `version.json` once and keeps that
  object.

The app also runs the daemon, and the daemon walks the runs. A restart of the app
stops the runs in progress.

## Decision

1. **The application menu has the edit roles.** The app sets an application menu
   with menu roles, because the webview gets its copy, paste and undo keys only
   from them.
2. **The app opens a link in the person's browser.** It listens to
   `new-window-open` and hands the link to the system. Only `http:`, `https:` and
   `mailto:` links open.
3. **The app tells the page about a download.** Electrobun shows nothing, so the
   app runs a script in the page that reports the download.
4. **The Dock icon goes through the Objective-C runtime.** On macOS the app asks
   AppKit: `[NSApp performSelectorOnMainThread:@selector(setApplicationIconImage:) …]`.
   AppKit takes the image only on the main thread. The icon of the app in Finder
   and Spotlight stays the one in the bundle.
5. **The Dock icon code uses alloc/init.** It does not use the autoreleasing
   constructors, because its thread has no autorelease pool.
6. **The app points the Updater at the chosen feed.** It sets `baseUrl` on the
   info object that the Updater keeps, because the Updater does not read the feed
   again.
7. **The app never restarts on its own for an update.** It checks the chosen feed
   at start and every few hours, and downloads a new version in the background.
   The person restarts from the menu when it suits them. Runs in progress would
   stop otherwise.

## Consequences

- Without the menu roles, copy, paste and undo do not work in the window.
- Without the link handler, a link that opens a new window does nothing.
- A change of the Dock icon code must keep the call on the main thread and must
  keep alloc/init.
- A change of feed works only while the Updater keeps the one info object.
- Each of points 1 to 6 can go when Electrobun does that work itself.
- Point 7 stays while the app runs the daemon.

## Where

- `apps/desktop/src/bun/index.ts`
- `apps/desktop/src/features/external/external.ts`
- `apps/desktop/src/features/moon/dock-icon.ts`
- `apps/desktop/src/features/updates/updates.ts`
