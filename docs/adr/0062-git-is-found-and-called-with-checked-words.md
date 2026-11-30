# 62. Git is found and called with checked words

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

On macOS, `/usr/bin/git` is a stub. It opens the install dialog of Apple when the command line
tools are missing. On a busy computer, a process sometimes cannot start, and real git is slow:
one test case with real git in two copies takes over 5 s.

A git command takes values from outside as arguments: the id of an object, the name of a
branch, a revision.

## Decision

1. **On macOS, Night Shift asks `xcode-select -p` before it runs git.** So it does not start
   the installer of Apple by accident.
2. **A `git --version` that fails is asked again before git counts as missing.** Git is on the
   PATH at that point. The failure is most often a process that could not start. The pauses are
   200 ms and 1 s (`PROBE_RETRY_MS`). A git that never answers counts as missing.
3. **Each value from outside is checked before it is an argument.** An object id is 40 or 64
   hex characters. A branch name follows the rules of `git check-ref-format`. So git reads the
   value as that and nothing else. A value that does not fit is refused as `invalid`.
4. **The tests of the hand-off have a timeout of 30 s.** Each case runs real git in two copies.

## Consequences

- A probe of git can take 1.2 s longer on a computer where git does not start.
- New code that gives git a value from outside passes it through `git-names.ts` first.
- The longer test timeout can go when the hand-off tests no longer run real git.

## Where

- `packages/engine/src/git/git.ts`
- `packages/engine/src/git/git-names.ts`
- `packages/engine/src/git/hand-off.test.ts`
