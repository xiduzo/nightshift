import { appRouter, runAccess } from "@nightshift/api";
import {
	type AccessRefusal,
	authEndpointAllowed,
	MCP_PATH,
	PEER_ADDRESS_HEADER,
} from "@nightshift/auth";
import { WEBHOOK_PATH } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { OpenAPIReferencePlugin } from "@orpc/openapi/plugins";
import { ORPCError, onError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { BatchHandlerPlugin } from "@orpc/server/plugins";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { Hono, type Context as HonoContext } from "hono";
import { compress } from "hono/compress";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { leaseHealth, readHeartbeat } from "../runtime";
import type { Sync } from "../sync";
import { artifactFileResponse, artifactNotFound } from "./artifact-file";
import { type HttpServices, requestContexts } from "./context";
import { desktopOrigins } from "./origins";
import { decodedRequest, UnreadableBody } from "./request-encoding";
import { runExportResponse } from "./run-export";
import { runFileNotFound, runFileResponse } from "./run-file";
import type { DaemonServe } from "./serve";
import { acceptsGzip, gzipEventStream } from "./stream-encoding";
import { peerAddress } from "./this-computer";
import { webhookResponse } from "./webhook";

export const SYNC_PATH = "/sync";

const API_REFERENCE = "/api-reference";

const API_REFERENCE_PAGES = new Set([
	API_REFERENCE,
	`${API_REFERENCE}/spec.json`,
]);

export function createHttp(
	services: HttpServices & {
		corsOrigin: string;
		dataDir: string;
		leaseOwner: string;
		sync: Sync;
		serve: Pick<DaemonServe, "hostname" | "tls">;
		logRequests?: boolean;
	},
): DaemonServe {
	const {
		corsOrigin,
		dataDir,
		leaseOwner,
		sync,
		serve,
		logRequests,
		...httpServices
	} = services;
	const { auth, db, connections, engine } = httpServices;
	const { access, authAccess, createContext, mcp } =
		requestContexts(httpServices);
	const app = new Hono();

	app.get("/health", async (c) => {
		try {
			const health = leaseHealth(await readHeartbeat(db), {
				owner: leaseOwner,
			});
			return c.json(
				{ status: health.status, heartbeatAgeMs: health.heartbeatAgeMs },
				health.healthy ? 200 : 503,
			);
		} catch {
			return c.json({ status: "unknown", heartbeatAgeMs: null }, 503);
		}
	});

	if (logRequests) app.use(logger());

	app.post(`${WEBHOOK_PATH}/:projectId/:scheduleId`, (c) =>
		webhookResponse(engine, c.req.raw, {
			projectId: c.req.param("projectId"),
			scheduleId: c.req.param("scheduleId"),
		}),
	);
	app.use(
		"/*",
		cors({
			origin: [corsOrigin, ...desktopOrigins],
			allowMethods: ["GET", "POST", "OPTIONS"],
			allowHeaders: ["Content-Type", "Authorization", "x-orpc-batch"],
			credentials: true,
		}),
	);
	app.use(compress());

	app.on(["POST", "GET"], "/api/auth/*", async (c) => {
		const { headers, hostAccess } = await authAccess(c);
		if (!hostAccess.allowed) {
			const path = c.req.path.replace(/^\/api\/auth/, "");
			if (!authEndpointAllowed(hostAccess, path)) {
				return c.json(
					{ code: hostAccess.code, message: hostAccess.message },
					403,
				);
			}
		}
		const forwarded = new Headers(headers);
		forwarded.delete(PEER_ADDRESS_HEADER);
		const peer = peerAddress(c);
		if (peer) forwarded.set(PEER_ADDRESS_HEADER, peer);
		return auth.handler(new Request(c.req.raw, { headers: forwarded }));
	});

	app.on(["GET", "HEAD"], "/.well-known/*", (c) => auth.handler(c.req.raw));

	app.on(["GET", "POST", "DELETE"], MCP_PATH, async (c) => {
		try {
			return await mcp(c.req.raw);
		} catch (error) {
			if (!(error instanceof Refusal)) throw error;
			return c.json(
				{ code: error.kind, message: error.message },
				error.kind === "signed-out" ? 401 : 403,
			);
		}
	});

	const refused = (c: HonoContext, refusal: AccessRefusal) =>
		c.json({ code: refusal.code, message: refusal.message }, refusal.status);

	app.get("/api/runs/:id/export", async (c) => {
		const runId = c.req.param("id");
		const found = await runAccess({ access: await access(c), engine }, runId, {
			run: ["export"],
		});
		if (!found.allowed) return refused(c, found);
		return runExportResponse(
			{ db, dataDir, connections },
			runId,
			found.spaceId,
			{ gzip: acceptsGzip(c.req.header("accept-encoding") ?? null) },
		);
	});

	app.get("/api/runs/:id/artifacts/:artifactId", async (c) => {
		const runId = c.req.param("id");
		const found = await runAccess({ access: await access(c), engine }, runId);
		if (!found.allowed) {
			return found.code === "NOT_FOUND"
				? artifactNotFound()
				: refused(c, found);
		}
		return artifactFileResponse(
			engine.space(found.spaceId, {
				personId: found.session.user.id,
				door: "session",
			}),
			c.req.raw,
			runId,
			c.req.param("artifactId"),
		);
	});

	app.get("/api/runs/:id/files/*", async (c) => {
		const runId = c.req.param("id");
		const found = await runAccess({ access: await access(c), engine }, runId);
		if (!found.allowed) {
			return found.code === "NOT_FOUND" ? runFileNotFound() : refused(c, found);
		}
		return runFileResponse(
			engine.space(found.spaceId, {
				personId: found.session.user.id,
				door: "session",
			}),
			c.req.raw,
			runId,
		);
	});

	const logUnanswered = (error: unknown) => {
		if (!(error instanceof ORPCError))
			console.error("[http] a call failed:", error);
	};

	const apiHandler = new OpenAPIHandler(appRouter, {
		plugins: [
			new OpenAPIReferencePlugin({
				schemaConverters: [new ZodToJsonSchemaConverter()],
			}),
		],
		interceptors: [onError(logUnanswered)],
	});

	const rpcHandler = new RPCHandler(appRouter, {
		plugins: [new BatchHandlerPlugin({ maxSize: 10 })],
		interceptors: [onError(logUnanswered)],
	});

	app.use("/rpc/*", async (c, next) => {
		let request: Request;
		try {
			request = await decodedRequest(c.req.raw);
		} catch (error) {
			if (!(error instanceof UnreadableBody)) throw error;
			return c.json({ message: error.message }, error.status);
		}
		const rpcResult = await rpcHandler.handle(request, {
			prefix: "/rpc",
			context: await createContext(c),
		});
		if (rpcResult.matched) {
			const response = gzipEventStream(c.req.raw, rpcResult.response);
			return c.newResponse(response.body, response);
		}
		await next();
	});

	app.use(`${API_REFERENCE}/*`, async (c, next) => {
		const apiResult = await apiHandler.handle(c.req.raw, {
			prefix: API_REFERENCE,
			context: await createContext(c, {
				signedOut: API_REFERENCE_PAGES.has(c.req.path.replace(/\/+$/, "")),
			}),
		});
		if (apiResult.matched) {
			return c.newResponse(apiResult.response.body, apiResult.response);
		}
		await next();
	});

	app.get("/", (c) => {
		return c.text("OK");
	});

	return {
		...serve,
		fetch(request, server) {
			if (new URL(request.url).pathname === SYNC_PATH) {
				return sync.upgrade(request, server);
			}
			return app.fetch(request, server);
		},
		websocket: sync.websocket,
	};
}
