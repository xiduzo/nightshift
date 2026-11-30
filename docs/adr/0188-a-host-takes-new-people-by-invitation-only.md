# 188. A Host takes new people by invitation only

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Host can face the internet. Anyone who finds its address must not be able to
make an account on it. Night Shift has no email server, so it cannot send an
invitation or confirm an address.

## Decision

1. **A Host is invitation-only.** The first Person on it is the Host admin.
   After that, an email and password account is made only with a pending
   invitation of that email. The sign-up names the invitation (`invitationId`).
   So an invitation is also the account.
2. **The Members page shows the invitation link to copy.** A person shares the
   link by hand.
3. **An invitation link works for 7 days** (`INVITATION_DAYS`). To share a link
   by hand takes longer than an email.
4. **`invitations.get` is public.** The id is the secret of the link, and the
   page shows the invitation before anyone signs in.
5. **`invitations.accept` needs a session of the invited email.**

## Consequences

- Anyone with the link can read the invitation. Only the invited email can
  accept it.
- An invitation id must stay hard to guess, because it is the only secret of the
  link.
- The 7 days can become shorter when Night Shift sends email.

## Where

- `packages/auth/src/spaces/members/domain/members.ts`
- `packages/auth/src/auth.ts`
- `packages/api/src/spaces/router.ts`
