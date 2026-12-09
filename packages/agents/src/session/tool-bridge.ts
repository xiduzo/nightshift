import {
	LATEST_PROTOCOL_VERSION,
	SUPPORTED_PROTOCOL_VERSIONS,
} from "@modelcontextprotocol/server";
import { defineChatMiddleware } from "@tanstack/ai";
import {
	BRIDGED_MCP_SERVER_NAME,
	createToolBridgeCore,
	handleBridgeJsonRpc,
	hostForSandbox,
	nodeHttpBridgeProvisioner,
	provideToolBridgeProvisioner,
	type ToolBridgeProvisioner,
} from "@tanstack/ai-sandbox";
import {
	createLoopback,
	type LoopbackState,
	newLoopbackState,
} from "../loopback";
import { readsOnly } from "../tools";

type BridgeCore = ReturnType<typeof createToolBridgeCore>;

type Route = { core: BridgeCore; readOnly: ReadonlySet<string> };

const LOADED = { "anthropic/alwaysLoad": true };

type ListedTool = { name: string };

function listed(route: Route, tools: readonly ListedTool[]): ListedTool[] {
	return tools.map((tool) => ({
		...tool,
		...(route.readOnly.has(tool.name)
			? { annotations: { readOnlyHint: true } }
			: {}),
		_meta: LOADED,
	}));
}

const holder = globalThis as { nightshiftToolBridge?: LoopbackState<Route> };

export function toolBridgeState(): LoopbackState<Route> {
	holder.nightshiftToolBridge ??= newLoopbackState();
	return holder.nightshiftToolBridge;
}

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});

const rpcError = (status: number, code: number, message: string) =>
	json({ jsonrpc: "2.0", id: null, error: { code, message } }, status);

type RpcMessage = {
	id?: string | number | null;
	method?: unknown;
	params?: { protocolVersion?: unknown };
};

async function answer(route: Route, message: unknown): Promise<unknown> {
	const { core } = route;
	if (message === null || typeof message !== "object") {
		return handleBridgeJsonRpc(core, message);
	}
	const rpc = message as RpcMessage;
	if (rpc.id === undefined) return null;
	if (rpc.method === "ping") return { jsonrpc: "2.0", id: rpc.id, result: {} };
	const response = (await handleBridgeJsonRpc(core, message)) as {
		result?: { protocolVersion?: string; tools?: ListedTool[] };
	} | null;
	if (rpc.method === "tools/list" && response?.result?.tools) {
		response.result.tools = listed(route, response.result.tools);
	}
	if (rpc.method === "initialize" && response?.result) {
		const asked = rpc.params?.protocolVersion;
		response.result.protocolVersion =
			typeof asked === "string" && SUPPORTED_PROTOCOL_VERSIONS.includes(asked)
				? asked
				: LATEST_PROTOCOL_VERSION;
	}
	return response;
}

async function handle(route: Route, request: Request): Promise<Response> {
	if (request.method !== "POST") {
		return new Response(null, { status: 405, headers: { allow: "POST" } });
	}
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return rpcError(400, -32700, "Parse error.");
	}
	if (Array.isArray(body)) {
		const answers = (
			await Promise.all(body.map((m) => answer(route, m)))
		).filter((a) => a !== null);
		return answers.length > 0
			? json(answers)
			: new Response(null, { status: 202 });
	}
	const one = await answer(route, body);
	return one === null ? new Response(null, { status: 202 }) : json(one);
}

const REFUSALS = {
	unknown: () => rpcError(404, -32601, "Not found."),
	ended: () =>
		rpcError(
			404,
			-32001,
			"This Night Shift session has ended. Its tools are no longer available.",
		),
	unauthorized: () => rpcError(401, -32001, "Unauthorized."),
};

const openRoute = createLoopback<Route>({
	name: "tool-bridge",
	prefix: "/mcp/",
	state: toolBridgeState,
	handle,
	refuse: (why) => REFUSALS[why](),
});

export const sharedToolBridgeProvisioner: ToolBridgeProvisioner = {
	async provision(tools, options) {
		const { provider, ...core } = options;
		if (hostForSandbox(provider) !== "127.0.0.1") {
			return nodeHttpBridgeProvisioner.provision(tools, options);
		}
		const { url, token, close } = await openRoute({
			core: createToolBridgeCore(tools, core),
			readOnly: new Set(tools.filter(readsOnly).map((tool) => tool.name)),
		});
		return {
			name: BRIDGED_MCP_SERVER_NAME,
			url,
			token,
			close: async () => close(),
		};
	},
};

export const withSharedToolBridge = defineChatMiddleware({
	name: "nightshift-tool-bridge",
	setup(ctx) {
		provideToolBridgeProvisioner(ctx, sharedToolBridgeProvisioner);
	},
});
