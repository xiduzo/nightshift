# 60. An answer does not show what must stay hidden

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Night Shift holds secrets, and it shows output and errors to people who may not see all of it.
A leak has many small doors: an error message that names a server, a redirect that takes a
header along, a link that an agent made in the folder of a run, JSON text with a secret inside,
and an answer that says "not allowed" for a thing that the person may not know of.

A headless computer has no keychain, because it has no login session to unlock one.

## Decision

1. **A run or a Space that the Person may not see is "not found".** That is the same answer as
   for one that does not exist. The answer does not tell that it is there. A door maps the
   refusal to its own words.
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
5. **A hidden error is written with `Object.defineProperty`.** A `DOMException` has no setter
   for its message.
6. **A file of a run is read only when it is a regular file whose real path is its path in the
   folder.** The file opens without following a link, so a link that an agent made never
   reaches outside. A file in `.git` and a path with `..` are refused. The same rule holds for
   the files of a run on the run page.
7. **A value goes in the system keychain where it works, else in one file for each value.**
   Only this user can read the folder of those files. A headless computer uses the files.
   Device keys and the secrets of the Connections page both live there.

## Consequences

- A person without access cannot tell a hidden run from a run that does not exist. Support
  cannot tell either, from the answer alone.
- An error of a Web request with a secret URL names no server. The person finds the cause with
  less help.
- A request that needs its credentials after a redirect to another server fails there.
- Hidden JSON output can differ from the real output in layout and in the digits of a very big
  integer.
- On a headless computer, the safety of a secret is the safety of the files of that user.

## Where

- `packages/engine/src/access/domain/refusals.ts`
- `packages/engine/src/device/web-request/send-request.ts`
- `packages/engine/src/device/secret-mask.ts`
- `packages/engine/src/device/redact-error.ts`
- `packages/engine/src/device/read-file.ts`
- `packages/engine/src/key-store/keychain.ts`
