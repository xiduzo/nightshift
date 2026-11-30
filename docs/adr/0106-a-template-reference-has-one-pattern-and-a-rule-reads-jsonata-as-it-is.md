# 106. A template reference has one pattern, and a rule reads JSONata as it is

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A template reads a value with `{{name.path}}`. A run fills the references in, and the web
editor marks them. A rule is a JSONata expression. A rename of a step rewrites the rules
that name it.

Three facts of the tools:

- A global regular expression keeps its place between calls of `test` and `exec`.
- JSONata throws plain objects with a `message`, not `Error` instances.
- JSONata puts the end of a name, after its closing backtick, in `position`. It gives no
  start.

## Decision

1. **`TEMPLATE_REF` is the one pattern of a reference.** It matches one reference with the
   braces: the name, then `.key` for each path key. The web editor marks what it matches,
   so a marked reference is exactly one that a run fills in.
2. **`TEMPLATE_REF` is global, and code reads it with `matchAll` only.** `matchAll` copies
   the pattern. `test` and `exec` are never used on it.
3. **`ruleMessage` reads the message of a plain object too.** A check for `Error` only
   would lose the message of JSONata.
4. **A rename finds a name from its end and checks the text there.** `nameSpan` reads
   `position`, then compares the text before it with the name, with and without backticks.
   It gives null when the text is not the name, so a rewrite never lands in the wrong
   place.

## Consequences

- A second pattern for the editor would mark a reference that a run does not fill in, or
  miss one.
- A call of `test` or `exec` on `TEMPLATE_REF` gives a wrong answer on the next call.
- A rename skips a name it cannot find with certainty. It does not guess.
- Items 3 and 4 follow JSONata. A version that throws `Error` instances or gives the start
  of a name lets them go.

## Where

- `packages/flows/src/template/refs/template.ts`
- `packages/flows/src/template/rule/rule.ts`
