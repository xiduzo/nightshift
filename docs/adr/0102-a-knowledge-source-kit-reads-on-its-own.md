# 102. A Knowledge source kit reads on its own

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

One declaration (`defineSyncKit`) gives the kit of a Knowledge source and its kind. Each
sync does the same things: find its folder, check its programs, count its files, end as
synced or not. A project can copy a kit. The copy holds its shell as written.

The shell of a kit is a string in TypeScript. Parts of it go into `jq '...'`. So the
quoting of two languages limits what the text can hold.

The copy of the project that a run gets has only what git tracks.

## Decision

1. **Each sync command holds its own copy of the shared shell.** A kit that a project
   copied reads on its own, without a file of Night Shift next to it.
2. **A jq filter of a source holds no single quote.** It goes in `jq '...'`. The rule
   holds for the filter that makes plain text of a Jira description (Atlassian Document
   Format) and for the filter that makes rough markdown of a Confluence page.
3. **The shell of the web sync holds no `$` followed by `{`.** That pair is a template of
   the TypeScript string that holds the shell.
4. **The files source reads the folder of the project itself.** It does not read the copy
   of the run. Files that git ignores, such as `docs/private/`, become knowledge without a
   commit.

## Consequences

- The shared shell repeats in each command. A change to it changes each kit, and the
  copies in projects keep the old text.
- A single quote in a jq filter ends the argument of `jq` in the shell.
- The git source uses a partial clone. Over `file://` a partial clone needs a server that
  allows filters. So the test repository of `kits.test.ts` sets
  `git config uploadpack.allowFilter true`.
- The files source reads files that are not in git. A run on a Device without the folder
  of the project has no such files.

## Where

- `packages/flows/src/kits/knowledge/sync-kit.ts`
- `packages/flows/src/kits/knowledge/source-kits.ts`
- `packages/flows/src/kits/knowledge/web-source.ts`
- `packages/flows/src/kits/kits.test.ts`
