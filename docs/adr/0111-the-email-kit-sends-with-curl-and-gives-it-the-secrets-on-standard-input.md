# 111. The email kit sends with curl and gives it the secrets on standard input

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

`kit:email/send` sends one plain text email over SMTP. It is a Command, as ADR 23 asks of
work with one product. The server and its login are secrets with fixed names:
`EMAIL_SMTP_URL`, `EMAIL_SMTP_USER` and `EMAIL_SMTP_PASSWORD`. Another process on the
computer can read the arguments of a command. The recipient, the sender, the subject and
the body are values of a run.

## Decision

1. **The kit sends with `curl`.** Every computer has it.
2. **No secret is shell text or an argument.** The secrets reach the command as environment
   variables. They reach `curl` on its standard input (`--config -`).
3. **A header is one line.** A line break in the subject, the sender or a recipient goes,
   so a value cannot add a header.
4. **The subject and the body are encoded.** A subject with other than ASCII is encoded
   (RFC 2047). The body is base64. Any text and any line length arrive as they are.
5. **The server must use TLS** (`--ssl-reqd`).

## Consequences

- A change that passes the URL or the login as an argument of `curl` shows them to other
  processes.
- A change that keeps line breaks in a header lets a value of a run add a recipient or a
  header.
- A server without TLS cannot be used with this kit.

## Where

- `packages/flows/src/kits/email/send.ts`
