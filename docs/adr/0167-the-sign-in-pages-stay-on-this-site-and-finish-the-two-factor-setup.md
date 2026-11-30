# 167. The sign-in pages stay on this site and finish the two-factor setup

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

After a sign-in or the two-factor setup, the web app goes back to the page that sent the
person there. That page comes from the address, so anyone can write it.

The two-factor setup has an order that the pages must follow. The server turns two-factor on
before the backup codes show. From that moment the account status says that nothing is left
to set up, while the person still must save the codes. The Better Auth session hook empties
while it reloads.

## Decision

1. **A return page is a path of this app.** `safeRedirect` takes only a string with one
   leading slash. It refuses a value that starts with `//` or `/\`. A browser reads both as
   a link to another host, so they would send the person to another site after sign-in.
2. **The account page reads the account status query, not the session hook.** The session
   hook empties while it reloads. That would close a dialog in the middle of the two-factor
   setup.
3. **Once the setup started, only Done leaves the two-factor page.** A ref remembers that the
   status once said that a setup is needed. After that, the page does not send the person
   away when the status says that two-factor is on.
4. **The end of the setup revokes every other session.** A browser that signed in with the
   password alone signs in again. A failure of the revoke does not stop the end of the setup.

## Consequences

- A new prefix that a browser reads as another host must join the refusal in `safeRedirect`.
- A change of the account page to the session hook closes the setup dialog on a reload of
  the session.
- Without the ref, the two-factor page leaves before the person saves the backup codes.
- After the setup, the person signs in again on each other browser.

## Where

- `apps/web/src/features/access/access.ts`
- `apps/web/src/features/access/account-page.tsx`
- `apps/web/src/features/access/two-factor-page.tsx`
- `apps/web/src/features/access/two-factor-setup.tsx`
