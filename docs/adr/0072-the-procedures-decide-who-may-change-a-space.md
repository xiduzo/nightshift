# 72. The procedures decide who may change a Space

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Space has Members with roles. Its state lives in synced Yjs documents and in
the organization plugin of Better Auth. Three facts limit where a role can be
checked:

- A Yjs update cannot be checked per action (a rename, a removal).
- The hooks of the organization plugin read who acts from the call. That gives
  the actor of a `MemberChange`.
- The knowledge service checks no Space itself.

## Decision

1. **A Space document is read-only over sync.** A Member of the Space may open
   `space:<id>` to read. Every write to a Space document goes through the
   procedures, which check the role and log an event.
2. **A flows document is read-only for a browser.** A browser saves a flow
   through the procedures. A Device of a Member whose role may save and remove
   flows and save schedules changes the document (ADR 2).
3. **A knowledge document is read-only for a browser.** A Device of a Member
   whose role may start runs changes it (ADR 4).
4. **A Device key opens only its own Device document on its home Host**, plus
   Space documents to read.
5. **Every organization call carries the headers of the Person who acts.** The
   `Organizations` adapter goes through `auth.api` with those headers. No call
   may skip them, or the hooks cannot name who changed a Space or its Members.
6. **The dashboard procedure checks the Space before it reads kept notes.** It
   reads the kept notes of a project only when the project is in the Space of
   the session. This check is the only one.
7. **`roleOf` counts a membership of a Space that is gone.** It answers the role
   from the membership alone. `spacesOf` does not count such a membership. The
   deleted comment named "decision 87" as the source. No doc of the repository
   holds that decision, so its reason is not recorded here.

## Consequences

- A new kind of change to a Space needs a procedure. It cannot go over sync.
- A new procedure that reads knowledge of a project must check the Space
  itself.
- A new call to the organization plugin without the headers loses the actor in
  the event log.
- A caller of `roleOf` that needs a Space that exists must also ask `exists`.

## Where

- `packages/auth/src/access/application/authorize-document.ts`
- `packages/auth/src/access/adapters/out/better-auth-organizations.ts`
- `packages/auth/src/spaces/application/ports.ts`
- `packages/api/src/dashboard/router.ts`
