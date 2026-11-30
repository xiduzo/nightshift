# 170. The web app calls the address it came from

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The same web app runs in four places: served by a Host, served by the `nightshift` binary,
in the desktop window, and on the dev server. A Host has several addresses, and the one the
browser used is the one that answers.

The build prerenders pages. The prerender serves the build to itself and fetches its pages.
In a container, `localhost` binds `::1` while the fetch dials `127.0.0.1`
(`deploy/Dockerfile`).

## Decision

1. **The address of the Night Shift that the UI calls has one order.** A page that Night
   Shift served itself says so in a meta tag, and calls the address it came from. Else the
   desktop window names the daemon it started (`window.nightshiftDaemonUrl`). Else the UI
   calls the address it was built for (`VITE_SERVER_URL`): the dev server.
2. **The preview server of the build binds `127.0.0.1` by name.** The Vite configuration sets
   `preview.host` to it, so the prerender reaches the server in a container.

## Consequences

- A served page never calls a built address, so one build works at every address of a Host.
- A page that Night Shift serves must keep the meta tag, or it calls the built address.
- With `localhost` as the preview host, the prerender does not reach its server in a
  container.

## Where

- `apps/web/src/shared/api/daemon-url.ts`
- `apps/web/vite.config.ts`
