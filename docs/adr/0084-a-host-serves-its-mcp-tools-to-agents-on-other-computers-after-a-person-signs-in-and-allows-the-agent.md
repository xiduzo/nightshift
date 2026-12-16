# 84. A Host serves its MCP tools to agents on other computers, after a Person signs in and allows the agent

Status: accepted. Recorded 2026-12-16.

## Context

`nightshift mcp` serves the flow and run tools over MCP on stdio. It calls the daemon at
`/rpc` with no credentials. So it works only on the computer of the daemon: only a request from
this computer gets the local session (ADR 68).

A Host faces the internet (for example `https://nightshift.example.com`). A person wants an agent
on another computer (Claude Code, claude.ai, another MCP client) to use the same tools on that
Host, as that person.

- An MCP client finds how to sign in with OAuth 2.1. It reads the protected resource metadata
  (RFC 9728) and the authorization server metadata (RFC 8414). It registers itself (RFC 7591), or
  it names a Client ID Metadata Document. It sends PKCE with S256. It asks for a token for one
  resource (RFC 8707).
- Better Auth has an OAuth 2.1 provider for MCP (`@better-auth/mcp`, on
  `@better-auth/oauth-provider`). It needs the `jwt` plugin. It signs JWT access tokens that name
  the resource.
- A Host can require two-factor sign-in (ADR 70). A Device key and a request from this computer
  do not need it. A session of a person from another computer needs it.
- The tools already have one port to the API (`terminalPort`). Each tool calls an oRPC procedure.

## Decision

1. **The daemon serves MCP over Streamable HTTP at `/mcp`.** It is stateless: each request gets
   a new MCP server with the tools of `nightshift mcp` (`answerTools`). The tools call the
   router in the process (`createRouterClient`), not over HTTP.
2. **Better Auth is the authorization server, and `/mcp` is its one resource.** The resource is
   `/mcp` on `BETTER_AUTH_URL` (`mcpResourceOf`). The scopes are `nightshift` and
   `offline_access`. `/mcp` requires `nightshift`. A token for another resource fails.
3. **An agent registers itself.** Open dynamic client registration is on. Each client is public
   (no secret) and must use PKCE.
4. **The person signs in on the web app with the normal sign-in.** The sign-in page is `/login`
   and the consent page is `/connect`, on `CORS_ORIGIN`. Better Auth signs the request of the
   agent and puts it in the query of the page. The web auth client sends it with each POST
   (`oauthProviderClient`). So the password and the two-factor code continue the request, and the
   person never leaves the sign-in page for it.
5. **The person allows each agent once.** `/connect` names the agent and what it can do. Allow
   sends a code to the agent. Deny sends an error.
6. **A token acts as its Person, never as this computer.** The `sub` of the token is the Person.
   The door (`mcpDoor`) gives that Person a session cookie (`LocalSession.headersOf`). Then it
   opens the request as a request from another computer: the host access, the Spaces and the
   roles decide as they do for a browser (`openMcpRequest`). A Host that requires two-factor
   sign-in refuses a Person without it.
7. **The `/token` path of the `jwt` plugin is disabled, and so is its header on `get-session`.**
   A session must not give out a JWT that a resource could accept.
8. **The daemon serves `/.well-known/*` from Better Auth,** before the web app.

## Consequences

- An agent on another computer connects with one line, for example
  `claude mcp add --transport http nightshift https://nightshift.example.com/mcp`, and a sign-in
  in the browser.
- Eight new auth tables hold the clients, the codes, the tokens, the consents and the signing
  keys (migration `mcp_oauth`).
- Open registration lets anyone add a client. A client can do nothing until a Person signs in
  and allows it, and the consent page shows the name the client chose. Client ID Metadata
  Documents (`@better-auth/cimd`) can show a checked name later.
- The token of an agent uses the latest session of its Person. A change of the active Space by
  the agent also changes it in that browser.
- A signed-in Person without two-factor on a Host that requires it can reach the consent page.
  `/oauth2/consent` refuses them (ADR 70), and so does `/mcp`.
- No page lists the allowed agents, and nothing revokes a token yet. A token ends when it
  expires. A refresh token ends when it is not used. This needs a page on the Account screen.
- ADR 70 point 4 stays. That path is for a sign-in to Night Shift with another provider, and
  Night Shift still has none.
