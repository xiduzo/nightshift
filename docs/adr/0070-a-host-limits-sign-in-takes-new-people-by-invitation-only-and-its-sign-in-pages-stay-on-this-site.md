# 70. A Host limits sign-in, takes new people by invitation only, and its sign-in pages stay on this site

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A Host can face the internet in any mode, also without a proxy in front. Anyone who finds its
address must not get an account or unlimited sign-in tries.

- Better Auth turns its rate limit on in production only. The limit counts by the address of
  the client. Without a proxy, no header holds that address.
- The OAuth helper of the expo plugin redirects to any https site. Night Shift has no OAuth
  sign-in. The phone needs only the origin handling of the plugin.
- Night Shift has no email server. It cannot send an invitation or confirm an address.
- A Host can require two-factor sign-in with `NIGHTSHIFT_REQUIRE_TWO_FACTOR`
  (`nightshift serve --require-two-factor`).

After a sign-in or the two-factor setup, the web app goes back to the page that sent the person
there. That page comes from the address, so anyone can write it. The server turns two-factor on
before the backup codes show. From that moment the account status says that nothing is left to
set up, while the person still must save the codes. The Better Auth session hook empties while
it reloads.

## Decision

The limits:

1. **The rate limit is on, whatever `NODE_ENV` says.** Sign-in and the two-factor check each
   allow 5 tries in 60 seconds.
2. **The daemon names the computer at the other end of the connection.** On every request to
   Better Auth, it drops the `x-nightshift-peer` header that a client sent. It then sets the
   header to the address Bun saw. The limits count per computer without a proxy, and a client
   cannot forge the address.
3. **The rate limit reads the address in this order:** `cf-connecting-ip` (Cloudflare Tunnel),
   `x-forwarded-for` (a proxy), then `x-nightshift-peer`.
4. **The path `/expo-authorization-proxy` is disabled.**
5. **The two-factor policy throws on a value that is neither on nor off.** A typo never leaves
   a Host open.

Invitations:

6. **A Host is invitation-only.** The first Person on it is the Host admin. After that, an
   email and password account is made only with a pending invitation of that email. The
   sign-up names the invitation (`invitationId`). So an invitation is also the account.
7. **The id of an invitation is its secret.** The link that opens an invitation is
   `<origin>/invite/<invitation id>`. It holds nothing else. `invitations.get` is public,
   because the page shows the invitation before anyone signs in.
8. **The Members page shows the invitation link to copy.** A person shares the link by hand.
   The link works for 7 days (`INVITATION_DAYS`), because to share a link by hand takes longer
   than an email.
9. **`invitations.accept` needs a session of the invited email.**

The pages of the web app:

10. **A return page is a path of this app.** `safeRedirect` takes only a string with one
    leading slash. It refuses a value that starts with `//` or `/\`. A browser reads both as a
    link to another host.
11. **The account page reads the account status query, not the session hook.** An empty session
    hook would close a dialog in the middle of the two-factor setup.
12. **Once the setup started, only Done leaves the two-factor page.** A ref remembers that the
    status once said that a setup is needed. After that, the page does not send the person away
    when the status says that two-factor is on.
13. **The end of the setup revokes every other session.** A browser that signed in with the
    password alone signs in again. A failure of the revoke does not stop the end of the setup.

## Consequences

- A dev daemon has the same sign-in limits as a Host in production.
- The daemon must keep setting `x-nightshift-peer` itself. If it passes the header of a client,
  the limit can be avoided.
- A Host with a wrong `NIGHTSHIFT_REQUIRE_TWO_FACTOR` does not start. The person fixes the
  value.
- Anyone with the link can read the invitation. Only the invited email can accept it. An
  invitation id must stay hard to guess, and code that handles it must treat it as a secret.
- A new prefix that a browser reads as another host must join the refusal in `safeRedirect`.
- Without the ref, the two-factor page leaves before the person saves the backup codes.
- After the setup, the person signs in again on each other browser.
- Point 4 needs a new look when Night Shift gets an OAuth sign-in.
- Point 1 can go when Better Auth turns the rate limit on in every mode.
- The 7 days can become shorter when Night Shift sends email.

## Where

- `packages/auth/src/auth.ts`
- `packages/auth/src/access/host-access/domain/host-access.ts`
- `packages/auth/src/spaces/members/domain/members.ts`
- `packages/api/src/spaces/router.ts`
- `packages/daemon/src/http/app.ts`
- `apps/web/src/features/spaces/invite-dialog.tsx`
- `apps/web/src/features/access/access.ts`
- `apps/web/src/features/access/account-page.tsx`
- `apps/web/src/features/access/two-factor-page.tsx`
- `apps/web/src/features/access/two-factor-setup.tsx`
