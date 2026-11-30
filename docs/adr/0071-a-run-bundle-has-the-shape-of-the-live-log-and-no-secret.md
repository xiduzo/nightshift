# 71. A run bundle has the shape of the live log and no secret

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A run bundle is one run in its own small SQLite file: the run, its project and the project's
Clones, its steps, sessions and events, and the lines of its transcripts. A person can hand a
bundle to someone else. SQLite takes at most 32 766 bound values in one statement. Texts of a
run can hold a secret value, also inside a JSON text.

## Decision

1. **The tables keep the names and the columns of the daemon's database.** A query of the
   live log reads a bundle too.
2. **Nothing from settings, connections or secrets goes in.**
3. **Rows are inserted in slices of 500**, because of the limit of bound values.
4. **Secret values are taken out of the texts.** A JSON text is parsed, and only its strings
   change, so the result still parses. A text in which no value occurs stays the same, byte
   for byte.

## Consequences

- A change of a table of the live log changes the bundle, and the format version with it.
- A table with many columns needs a smaller slice: columns times rows must stay below 32 766.
- A replace on the raw JSON text can break the JSON, or miss a value that is escaped.

## Where

- `packages/engine/src/read/run-bundle.ts`
