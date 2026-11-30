# 145. A file of a run never runs as a page of Night Shift

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The daemon serves the files that a run wrote, so an image or a video shows in the
page. The file is whatever the run made. An HTML file with a script, served from the
origin of the daemon, would run with the session of the person.

Safari plays a video only through `Range` requests.

## Decision

1. **A file is served inline, in a sandbox without scripts.** The answer has
   `Content-Security-Policy: sandbox`. With `?download` the file is an attachment.
2. **No content sniffing.** The answer has `X-Content-Type-Options: nosniff`. A file
   without a media type is `application/octet-stream`.
3. **A `Range` request gets that part only.** The answer is 206 with `Content-Range`.
   A range that is not valid gets 416. A header with several ranges gets the whole
   file.

## Consequences

- A report in HTML shows without its scripts. That is the price.
- Do not remove the sandbox or the `nosniff` header to make a file show better.
- Without ranges, a video of a run does not play in Safari.

## Where

- `packages/daemon/src/http/served-file.ts`
