# 51. An answer does not show what must stay hidden

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Night Shift holds secrets, and it shows output and errors to people who may not see all of it.
A leak has many small doors. An error message names a server. A redirect takes a header along.
JSON text holds a secret. An answer says "not allowed" for a thing that the person may not know
of.

A run bundle is one run in its own small SQLite file. It holds the run, its project and the
project's Clones. It also holds the steps, sessions and events of the run, and the lines of its
transcripts. A person can hand a bundle to someone else.

A headless computer has no keychain, because it has no login session to unlock one.

## Decision

1. **A run or a Space that the Person may not see is "not found".** That is the same answer as
   for one that does not exist. A door maps the refusal to its own words.
2. **A message hides the name of the server when the URL came from a secret.** The address of a
   webhook is its key.
3. **A redirect to another origin never takes the credentials along.** The secret headers and
   the credential headers are dropped. That server is not the server of the secret, so a
   message may name it.
4. **JSON text is hidden as plain text when that is enough.** That is so for text that is no
   object, list or string as JSON, and for JSON that then reads as the hidden data does. The
   text keeps its layout. Else the text is the hidden data, written again. It then loses its
   layout, and a very big integer loses digits, because each number is read as JavaScript
   reads it. JSON too deep to write again is hidden as plain text.
5. **A run bundle holds no secret.** Nothing from settings, connections or secrets goes in.
   Secret values are taken out of the texts. A JSON text is parsed, and only its strings
   change, so the result still parses. A text in which no value occurs stays the same, byte
   for byte.
6. **The tables of a run bundle keep the names and the columns of the daemon's database.** A
   query of the live log reads a bundle too.
7. **A value goes in the system keychain where it works, else in one file for each value.**
   Only this user can read the folder of those files. A headless computer uses the files.
   Device keys and the secrets of the Connections page both live there.

`docs/steering/TECH.md` ("Key Constraints") holds the rules for a file
of a run.

## Consequences

- A person without access cannot tell a hidden run from a run that does not exist. Support
  cannot tell either, from the answer alone.
- An error of a Web request with a secret URL names no server. The person finds the cause with
  less help.
- A request that needs its credentials after a redirect to another server fails there.
- A replace on the raw JSON text can break the JSON, or miss a value that is escaped.
- A change of a table of the live log changes the bundle, and the format version with it.
- On a headless computer, the safety of a secret is the safety of the files of that user.

## Where

- `packages/engine/src/access/domain/refusals.ts`
- `packages/engine/src/device/web-request/send-request.ts`
- `packages/engine/src/device/secret-mask.ts`
- `packages/engine/src/read/run-bundle.ts`
- `packages/engine/src/key-store/keychain.ts`
