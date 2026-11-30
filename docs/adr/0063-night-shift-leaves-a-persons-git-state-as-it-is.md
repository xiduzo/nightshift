# 63. Night Shift leaves the git state of a person as it is

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A run works in a worktree of the clone of a person. The person works in the same clone: their
branches, their remote-tracking branches, their checkout, their index and their config. Several
runs can start at once in one clone, and git refuses a write while another write holds its lock.

Git cannot hold a branch inside the name of another branch. `nightshift/<run8>` is the branch
of the run itself.

## Decision

1. **A run starts from the newest commit of its base.** A branch that a remote has too is
   fetched first, in at most `BASE_FETCH_TIMEOUT_MS` (30 s) and never with a prompt. So a merge
   on the remote reaches the next run. When the branch of the clone has commits that the remote
   lacks, the branch of the clone wins: that is work of a person that is not pushed. The run
   warns when the two went apart. A fetch that fails starts from the branch of the clone, with
   a warning. It never stops the run.
2. **The fetch writes only a ref of its own, removed after.** It runs with `--refmap=`, so it
   does not update `origin/<branch>` on the side. Two starts at once would race for the lock of
   that ref, and the refs of the person stay theirs.
3. **One worktree gets its own `user.name` and `user.email`.** Commits in it are in the name of
   that Person. The clone and its other worktrees keep theirs. Config for one worktree needs
   `extensions.worktreeConfig` in the clone, as `git sparse-checkout` turns on. Without it, git
   ignores the file of the worktree. Night Shift writes the config of the clone only once,
   because git refuses a write while another one holds its lock.
4. **A snapshot of a worktree is a git tree, made on a copy of the index.** The index is copied
   to a file of its own. `git add -A` adds every change to that copy: staged, unstaged and
   untracked files, without the ignored ones. Then the tree is written. The worktree, its index
   and its branch do not change. Nothing refers to the tree, and git keeps it for weeks before
   a `gc` may prune it. So the changes of shell commands, formatters, codegen and lockfiles
   show, as well as the edits of an agent. A worktree with too many new files has no snapshot,
   and the diffs of one step stop at a size.
5. **The branch of one Call item is `nightshift/<run8>-<id>-<title>`.** It is not
   `nightshift/<run8>/…`, because the branch of the run has that name.
6. **The ref of handed work has a hash of the branch name (SHA-256).** A branch `a` and a later
   branch `a/b` both need a ref, and git cannot nest them.
7. **A hand-off writes that ref as a note when the work is handed on.** Without the note, a
   later rewrite of the branch is refused.
8. **A local branch is deleted with `git branch -D`.** `-d` judges by the checked-out branch of
   the clone, and refuses a branch that is only pushed. The caller has checked where the
   commits are kept. Night Shift never deletes a remote branch.
9. **A step that only reads the copy of the run goes to the Device that holds the copy.** A
   Hand-off would refuse what a step on another Device did not commit.

## Consequences

- A run can start from a branch of the clone that is behind the remote, after a failed fetch.
  The warning says so.
- The clone of a person gets `extensions.worktreeConfig`. That is the one setting that Night
  Shift writes in the config of the clone.
- A snapshot older than some weeks can be gone after a `gc`.
- An edit of the names of the run branches must keep them free of nesting. ADR 28 reads
  `nightshift/<short>` and `nightshift/<short>-…` as run branches.
- A caller of the branch delete must check first where the commits are kept. `-D` does not.

## Where

- `packages/engine/src/git/worktrees.ts`
- `packages/engine/src/git/worktree-places.ts`
- `packages/engine/src/git/worktree-changes.ts`
- `packages/engine/src/git/hand-off.ts`
- `packages/engine/src/git/run-branches.ts`
- `packages/engine/src/contract/branches/item-branch.ts`
- `packages/engine/src/graph/step/begin-step.ts`
