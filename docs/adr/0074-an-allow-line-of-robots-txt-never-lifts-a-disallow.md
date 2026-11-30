# 74. An Allow line of robots.txt never lifts a Disallow

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A reader of a site (ADR 39) reads its `robots.txt` first. The file has `Disallow` lines,
`Allow` lines that make exceptions to them, and `Sitemap:` lines. A full reading of the
exceptions needs the matching rules of the standard. A mistake there reads a page that the
site keeps readers out of.

## Decision

The reader takes the `Disallow` lines of the `User-agent: *` group as address prefixes. A
`*` ends the prefix, and a final `$` is dropped. It also takes the `Sitemap:` lines.
`Allow` lines do not lift a `Disallow`: a reader reads less, never more.

## Consequences

- A page that a site allows inside a disallowed folder is not read.
- A change that honours `Allow` must implement the matching rules in full. A partial
  version can read what a site disallows.

## Where

- `packages/engine/src/knowledge/readers/domain/site.ts`
