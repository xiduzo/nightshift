# 66. A value of a run is never shell text and never reads a secret

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A template puts a value of a run into the text of a node: `{{worker.summary}}`. An agent, a
web page or a webhook writes that value, not a person. It can hold `$(...)`. It can also
hold `${NAME}`, which is how the text of a node reads a secret.

The value of a variable is kept and logged.

## Decision

1. **A template value reaches a Command as an environment variable.** A Command runs with
   `sh -c`. `renderCommand` changes each reference into `${NS_...}` and puts the value, as
   text, in `env`. A person writes `echo "{{worker.summary}}"`, and the shell sees
   `echo "${NS_WORKER_SUMMARY}"`. The shell never runs the value.
2. **Only the own text of a node reads secrets.** `secretParts` splits the text that the
   person wrote into text and `${NAME}` references. A value that a template renders stays
   text. A `${NAME}` in it is never filled.
3. **A secret never lands in a variable.** The check of a flow refuses `${NAME}` in the
   initial value of a variable and in a write to one.

ADR 65 keeps the secret
headers of a webhook out of its event.

## Consequences

- A person quotes a reference in a Command like any shell variable.
- The same reference twice shares one variable. Two references that map to one name get
  `_2`, `_3` on the later ones.
- A change that renders a value into the text of a command lets the output of an agent run
  as shell.
- A change that fills secrets after the templates lets a value of a run read any secret.

## Where

- `packages/flows/src/template/refs/template.ts`
- `packages/flows/src/nodes/do/command.ts`
- `packages/flows/src/nodes/names/secret-refs.ts`
- `packages/flows/src/validate/values.ts`
