# 69. A clone from GitHub lands whole or not at all

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Night Shift clones a GitHub repository into a folder it manages. A clone can fail or stop
half way. GitHub names a repository in its own case (`Acme/App`). A person's clone may name
it in another (`acme/app`). Adding a project reads its folder with git, and it takes a hold
on the Space that a Space move waits for.

## Decision

1. **A clone goes into a hidden folder next to the final one.** Night Shift renames it when
   git is done. A clone that fails or stops leaves nothing half done at the final place.
2. **The clone's `origin` is made to name the repository as the project does**, when both
   name one repository in another case. When the clone holds another repository, the match
   says false.
3. **git reads the folder before the hold on the Space.** A Space move waits for none of the
   git work.

## Consequences

- A folder at the final place is always a whole clone.
- A clone straight into the final folder can leave a half clone that looks like a project.
- A compare of remotes that respects case refuses a person's own clone of the repository.
- git work inside the hold makes a Space move wait for it.

## Where

- `packages/engine/src/projects/copies/adapters/out/node-git-hub-clones.ts`
- `packages/engine/src/projects/copies/application/ports.ts`
- `packages/engine/src/projects/catalog/application/add-project.ts`
