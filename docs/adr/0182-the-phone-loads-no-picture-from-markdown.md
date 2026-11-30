# 182. The phone loads no picture from Markdown

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The phone shows Markdown text that comes from runs and Gates. A picture in
that text can name any server. To load it is a request from the phone to that
server.

## Decision

The phone loads no picture from the text, so nothing loads from another
server. A picture on the web shows as a link that opens it. The link text is
the alt text, then the title, then the address. A picture whose address is not
a link the phone can open shows as its words only, or as nothing.

## Consequences

- Text on the phone shows no inline pictures.
- A change that renders pictures makes the phone call the servers that a text
  names. Do not add it without a new decision.

## Where

- `apps/mobile/src/shared/markdown/markdown.tsx`
