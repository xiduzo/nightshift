# 107. A value of a run is never shell text and never reads a secret

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A template puts a value of a run into the text of a node: `{{worker.summary}}`. A person
does not write that value. An agent, a web page or a webhook does. The output of an agent
can hold `$(...)`. It can also hold `${NAME}`, which is how the text of a node reads a
secret.

The value of a variable is kept and logged. Templates and rules read the event of a
webhook.

## Decision

1. **A template value reaches a Command as an environment variable.** A Command runs with
   `sh -c`. `renderCommand` changes each reference into `${NS_...}` and puts the value, as
   text, in `env`. A person writes `echo "{{worker.summary}}"`, and the shell sees
   `echo "${NS_WORKER_SUMMARY}"`. The value never becomes shell text, so the shell never
   runs it.
2. **Only the own text of a node reads secrets.** `secretParts` splits the text that the
   person wrote into text and `${NAME}` references. A value that a template renders stays
   text. A `${NAME}` in it is never filled, so a value of a run cannot name a secret and
   get it.
3. **A secret never lands in a variable.** The check of a flow refuses `${NAME}` in the
   initial value of a variable and in a write to one.
4. **The event of a webhook has no header with a secret or a session.** The event drops
   `authorization`, `proxy-authorization`, `cookie`, `x-hub-signature`,
   `x-hub-signature-256` and `x-gitlab-token`.

## Consequences

- A person quotes a reference in a Command like any shell variable.
- The same reference twice shares one variable. Two references that map to one name get
  `_2`, `_3` on the later ones.
- A change that renders a value into the text of a command lets the output of an agent run
  as shell.
- A change that fills secrets after the templates lets a value of a run read any secret.
- A new header that carries a secret must go on the list before a webhook of that kind is
  used.

## Where

- `packages/flows/src/template/refs/template.ts`
- `packages/flows/src/nodes/do/command.ts`
- `packages/flows/src/nodes/names/secret-refs.ts`
- `packages/flows/src/validate/values.ts`
- `packages/flows/src/schedules/webhooks.ts`
