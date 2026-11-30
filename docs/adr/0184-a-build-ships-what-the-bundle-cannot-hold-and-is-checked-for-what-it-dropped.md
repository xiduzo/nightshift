# 184. A build ships what the bundle cannot hold, and is checked for what it dropped

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Night Shift ships as a desktop app and as one binary. Bun bundles the code of
both. A bundle does not hold everything, and it can lose code:

- libsql loads its native binary from `@libsql/<platform>` at run time. The
  bundle cannot inline that package.
- `@tanstack/ai-persistence` is an optional peer of `@tanstack/ai-sandbox`. The
  sandbox imports it only when it is used.
- Code that Night Shift loads later (`await import(...)`) is a namespace object
  in the bundle: `__export(exports_x, { name: () => binding })`. The 2026-11-17
  nightly left modules out of such a namespace. Its getters named bindings that
  the bundle did not declare. The app started, but every agent session ended
  with `ReferenceError: withSandbox is not defined`.

## Decision

1. **The desktop app ships the libsql native package next to the bundle.** The
   build takes it from the copy that `libsql` itself resolves.
2. **The binary bundle marks `@tanstack/ai-persistence` external.** The bundler
   must not resolve an optional peer that loads only when it is used.
3. **The binary keeps its names.** The build minifies whitespace and syntax, and
   not identifiers. A stack trace from the binary still reads.
4. **A check reads each built app archive before the release workflow uploads
   it.** `check-bundle.ts` opens the main-process bundle in each
   `artifacts/*.tar.zst`. It fails the build when a getter of a lazily loaded
   namespace names a binding that the bundle does not declare.
5. **The check allows a known list.** `parseRoles`, `hasPermission` and
   `getOrgAdapter` dangle in every build. Bun renames these bindings of the
   organization plugin of better-auth. `@better-auth/api-key` loads them only to
   check a key that an organization owns. Device keys belong to a user, so Night
   Shift never runs that path.

## Consequences

- A release with a dropped binding fails at build time, not in an agent session.
- A new name on the known list needs a proof that Night Shift never runs its
  path.
- The known list can go when Bun no longer renames those bindings.
- The check can go when Bun keeps every binding of a lazily loaded namespace.
- A new package that loads a native binary at run time must ship next to the
  bundle too.

## Where

- `apps/desktop/electrobun.config.ts`
- `apps/desktop/scripts/check-bundle.ts`
- `apps/server/scripts/build-binary.ts`
