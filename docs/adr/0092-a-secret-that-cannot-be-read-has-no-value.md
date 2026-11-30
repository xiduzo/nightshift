# 92. A secret that cannot be read has no value

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A secret has a scope (ADR 13, ADR 18). The values of a use come from the environment, the
keychain of this computer, the Space and the Project of the run, then Personal. The most
specific scope wins. The Project and the Personal secrets live on a Host, which can be away.
The keychain of the system cannot list the names it holds. The daemon starts the devices after
the stores, so the Personal secrets are not reachable when the stores are made.

## Decision

1. **The read fails closed.** When the Project or the Personal secrets cannot be read, a name
   this computer last knew as one of them has no value. It does not get a value of another
   scope. Other names still read the scopes that answered.
2. **The Device document keeps the saved names and their times.** It holds each saved name with
   when it was set, and when each name was last used. It holds names and times, never values.
3. **The Personal secrets are a function that can return null.** The scopes read it at each
   use. Null means: not reachable yet. Without the function, the computer has no Personal scope.
4. **The values to take out of the output of a session cover the wider scopes.** A Project or
   Space value of a name that a Personal value shadows is one more value to take out.
5. **A use time is written at most once a minute for each name, and the use never waits.** The
   document logs a failed write. A lost time is fine.
6. **A missing variable refuses the whole set of MCP servers.** `expandMcpServers` expands
   `${NAME}` in the `env` values and `headers` only. A server that starts without its token
   fails later and less clearly. The message names the server and the variable, never a value.
7. **No value reaches a log.** The values stay in the answer of the read.

## Consequences

- A step that needs a Project or Personal secret gets no value while its Host is away. It does
  not run with the wrong one.
- A fallback to a wider scope for an unreadable name breaks decision 1.
- The times of use can be up to a minute old, and one can be lost.
- An Agent node with one MCP server that lacks a variable starts none of its servers.

## Where

- `packages/engine/src/secrets/uses/application/resolve-secrets.ts`
- `packages/engine/src/secrets/uses/application/list-secret-values.ts`
- `packages/engine/src/secrets/uses/application/note-secret-use.ts`
- `packages/engine/src/secrets/scopes/application/ports.ts`
- `packages/engine/src/secrets/scopes/wire.ts`
- `packages/engine/src/settings/connections/domain/mcp-expansion.ts`
