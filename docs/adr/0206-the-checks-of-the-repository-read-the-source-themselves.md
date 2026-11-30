# 206. The checks of the repository read the source themselves

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Scripts check the structure rules of `docs/steering/STRUCTURE.md` in every
workspace. The pre-commit hook and CI run them. The scripts and their
tests meet these facts:

- Bun finds an import that names no file only when it runs the file. It
  drops an `import type` unread. So a moved folder can leave a test file
  that does not load.
- Biome's `correctness/noUnresolvedImports` does not read a type written as
  `import("x").Name`. It fails correct imports of packages (`Fragment` of
  React). It has no option for relative paths only.
- `verbatimModuleSyntax` makes a type export say `type`.
- A git hook sets `GIT_*` variables. With `GIT_DIR`, git works on the
  repository of the hook, not on the folder it runs in.
- The default timeout of a test is 5 s of wall time. Other processes on a
  busy computer count there.
- plop renders an answer over a template value of the same name.
- The usage export writes an event name as a log field. The registry does
  not list it as an attribute, and the redaction processor of the Collector
  drops a key that is not allowed.

## Decision

1. **Rule (r) is a check of its own.** `scripts/verticals/unresolved-imports.ts`
   fails a relative or aliased import that names no file. It reads every
   import form that `parse` reads, in the source and the tests of every
   workspace, also those in `NOT_CHECKED`. Biome's rule is not enough, for
   the reasons above.
2. **The syntax tells a value export from a type export.** The check reads
   the `type` keyword and needs no type checker. `verbatimModuleSyntax`
   makes this safe.
3. **A check starts git without the `GIT_*` variables.** `gitEnv` gives the
   environment without them. So git works on the folder the check names,
   also inside a hook.
4. **The two tests that run a check on the whole repository get 120 s.**
   The default 5 s is wall time, and a busy computer needs more.
5. **The speed test of the check measures CPU time, not wall time.** It
   guards against an accidental O(n²), for example a parse per import. It
   does not guard against a slow computer. So it measures the CPU time of
   the check itself, in the process of the test. A build or other tests do
   not count. The check takes about 2 s of CPU on a laptop. A slip into
   O(n²) costs many times that, so the bound of 15 s is generous.
6. **The Collector allowlist check requires the event name.** The export
   sends it, and the redaction processor would drop it without a line in
   the allowlist. The check requires it though the registry does not list
   it.
7. **No question of a generator has the name of a template value.** The
   template value `about` is the example. An answer of that name would
   replace the value in every template.

## Consequences

- Biome's `noUnresolvedImports` stays off. Point 1 can go when Biome reads
  `import("x").Name`, accepts correct package imports and has an option for
  relative paths only.
- When `verbatimModuleSyntax` goes off, point 2 counts a type export
  without `type` as a value.
- A new check that starts git uses `gitEnv`. Without it, the check reads
  the wrong repository in the pre-commit hook.
- The speed test does not fail on a busy computer. It fails when the check
  needs more than 15 s of CPU.
- A new template value needs a look at the names of the questions.

## Where

- `scripts/verticals/unresolved-imports.ts`
- `scripts/verticals/source-file.ts`
- `scripts/check-verticals.test.ts`
- `scripts/check-collector-allowlist.ts`
- `turbo/generators/config.ts`
