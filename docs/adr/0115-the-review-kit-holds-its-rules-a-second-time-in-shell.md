# 115. The review kit holds its rules a second time, in shell

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

`kit:knowledge/review-learnings` shows the proposed learnings at a Gate. Its Keep and
Delete are Commands. They run where no TypeScript runs. So the rules that the engine has
in TypeScript need a second form in shell and awk. The text of that form goes into the
shell and into JSON as it is.

Facts of the shell and of awk shape this second form:

- What a character range such as `a-z` holds in the shell depends on the locale.
- A name without quotes can act as a pattern in the shell.
- What a written `\\\\` gives in a replacement differs between awk programs.
- A shell function call copies all the arguments of its caller.

A Command can write a proposed learning file of its own. Keep adds all of that file to
what agents read.

## Decision

1. **The rule for the name of a proposed learning exists twice.** `proposedLearningOf` is
   the TypeScript form. `is_proposed_learning "$name"` (`IS_PROPOSED_LEARNING_SHELL`) is
   the shell form, next to the first. `layout.test.ts` and `learnings-kit.test.ts` of the
   engine run both forms.
2. **The characters that start an id are spelled out, not written as a range.** The shell
   form uses the same string (`ID_START`), and a range depends on the locale there.
3. **Keep and Delete turn patterns off with `set -f`.** A name is never a pattern. The
   names split on spaces, and the rule for a name lets no space through.
4. **Keep and Delete are the second form of `settle`.** `settle` is in the Learnings
   module of the engine. What `settle` refuses, the kit skips.
5. **The Gate shows each line of a file, not only the notes.** It leaves out only the
   header of Night Shift and blank lines. The Gate must not hide text that Keep adds to
   what agents read. The header cannot hide a line: its lines match only with one word for
   the run.
6. **The awk program of the Gate writes JSON without jq.** It escapes backslashes and
   quotes, makes tabs spaces, and joins lines with `\n`. A backslash doubles through `&&`,
   because awk programs differ on a written `\\\\`.
7. **The lines the Gate adds hold no quote and no backslash.** The Gate says them under a
   note that replaces or retires a kept note (ADR 48). The words go into the shell and
   into JSON as they are.

## Consequences

- A change to one form of a rule needs the same change to the other form. The tests that
  run both forms show a difference.
- The test of `layout.test.ts` calls the shell with 500 names for each call. One call with
  all names is too heavy, because the function call copies the arguments.
- A range in `ID_START` makes the shell form accept other names on a Device with another
  locale.
- A name with a space would split into two names. The rule for a name must keep spaces
  out.
- A quote or a backslash in a line of the Gate breaks the shell or the JSON of the Gate.

## Where

- `packages/flows/src/kits/knowledge/layout/layout.ts`
- `packages/flows/src/kits/knowledge/layout/layout.test.ts`
- `packages/flows/src/kits/knowledge/learning-file/learning-file.ts`
- `packages/flows/src/kits/knowledge/review-learnings.ts`
