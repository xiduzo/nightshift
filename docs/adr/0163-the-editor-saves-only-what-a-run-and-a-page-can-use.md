# 163. The editor saves only what a run and a page can use

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Some values pass the format of a flow and still fail later. An unattended run has nobody to
approve a command. The exits of a Command node are read in order, and the exit without a
code is the catch-all. A flow with `{{` in a value is a template. A schedule holds times with
no time zone of their own.

## Decision

1. **The editor warns about an Agent node whose permission mode refuses commands.** The
   modes are "Accept edits" (`acceptEdits`) and "Ask for each tool" (`default`). With nobody
   there to approve them, a command such as `git commit` fails. The message tells the person
   to pick Auto for the node or its profile.
2. **A new exit code of a Command node goes before the catch-all.** The catch-all stays
   last, so the exits with a code match first.
3. **The knowledge page refuses a source value with `{{`.** The value would make the flow of
   the source a template, and the page could not edit it again.
4. **A schedule is saved with the time zone of the person who saves it.** The times of a
   schedule are on the clock of that person. The save sends `readerTimeZone()` with the
   schedules.

## Consequences

- A new permission mode that refuses commands needs the same warning.
- An exit after the catch-all never matches.
- A person in another time zone who saves the schedules of a project moves their times to
  the clock of that person.

## Where

- `apps/web/src/features/flows/editor/draft/flow-draft.ts`
- `apps/web/src/features/flows/editor/inspector/command-fields.tsx`
- `apps/web/src/features/knowledge/layout/source-dialog.tsx`
- `apps/web/src/features/flows/schedules/schedule-board.tsx`
