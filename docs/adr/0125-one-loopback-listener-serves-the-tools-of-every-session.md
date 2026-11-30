# 125. One loopback listener serves the tools of every session

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A harness reaches the tools of Night Shift (`report_step`, the permission prompt) over
MCP. The default bridge of TanStack AI opens one `node:http` listener for each session, on
a random port.

In the dev daemon those listeners died while their session still ran. The operating system
then gave the free port to the bridge of the next session. The next call of the first
session reached the wrong bridge: "MCP server "tanstack" rejected the Authorization
header". The report was lost and the step hung. This is the incident of 2026-10-20.

A `bun --hot` reload evaluates each module again.

## Decision

1. **One listener for each process and kind.** `createLoopback` shares one `Bun.serve` on
   127.0.0.1 between all open routes of one kind. Each route has its own path and bearer
   token. A call never reaches the tools of another session. A call for a session that
   ended gets a clear answer, not a wrong-token error.
2. **The listener is checked.** The check runs before each new route, and every `WATCH_MS`
   (2 s) while routes are open.
3. **A dead listener is logged and opened again on the same port.** The URLs of running
   sessions stay valid.
4. **The same port is opened first, and the dead server is not stopped first.** When its
   socket is already gone, a stop could close a descriptor that now belongs to someone
   else. Only when the port is still bound does the code stop the old server and try again.
5. **The state lives on `globalThis`.** A `bun --hot` reload keeps the listener and its
   routes. The tool bridge keeps its state there too.
6. **No idle timeout.** `idleTimeout` is 0. A call can run as long as its work does.
7. **The bridge is stateless.** It serves the MCP Streamable HTTP transport: a POST with a
   JSON-RPC message or batch, answered with JSON. GET gets 405, which the spec allows.
   Dispatch is `createToolBridgeCore` and `handleBridgeJsonRpc` of TanStack AI.
8. **The bridge agrees on the protocol version of the client.** It does so when the SDK
   knows that version. Else it answers the latest one. The bridge serves tools only, and
   every version handles tools the same way.

## Consequences

- The log line "[tool-bridge] Port … stopped answering" shows a listener that died and
  came back.
- ADR 39 builds the page reader on the same listener.
- A listener for each session brings the incident back.
- An idle timeout cuts a long tool call, and the step loses its report.
- When the bridge serves more than tools, point 8 needs a new look.

## Where

- `packages/agents/src/loopback/loopback.ts`
- `packages/agents/src/session/tool-bridge.ts`
