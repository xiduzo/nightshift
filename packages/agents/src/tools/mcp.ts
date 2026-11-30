import { homedir } from "node:os";
import type {
	CallToolResult,
	Client,
	RequestOptions,
} from "@modelcontextprotocol/client";
import { isRecord } from "@nightshift/flows";
import type { McpServerConfig } from "../port";

export const MCP_TIMEOUT_MS = 20_000;

export type McpToolInfo = {
	name: string;
	description: string | null;
	inputSchema: Record<string, unknown>;
	outputSchema?: Record<string, unknown>;
};

export type McpToolCall = {
	text: string;
	structuredContent: Record<string, unknown> | null;
	isError: boolean;
};

async function transportFor(config: McpServerConfig) {
	if ("command" in config) {
		const { getDefaultEnvironment, StdioClientTransport } = await import(
			"@modelcontextprotocol/client/stdio"
		);
		return new StdioClientTransport({
			command: config.command,
			args: config.args,
			env: { ...getDefaultEnvironment(), ...config.env },
			cwd: homedir(),
			stderr: "pipe",
		});
	}
	const { StreamableHTTPClientTransport } = await import(
		"@modelcontextprotocol/client"
	);
	return new StreamableHTTPClientTransport(new URL(config.url), {
		requestInit: { headers: config.headers },
	});
}

export async function withMcpClient<T>(
	config: McpServerConfig,
	work: (client: Client) => Promise<T>,
	options: {
		timeoutMs?: number;
		signal?: AbortSignal;
		timeout?: "connect" | "all";
	} = {},
): Promise<T> {
	const timeoutMs = options.timeoutMs ?? MCP_TIMEOUT_MS;
	const { Client } = await import("@modelcontextprotocol/client");
	const client = new Client({ name: "nightshift", version: "1.0.0" });
	const transport = await transportFor(config);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let onAbort: (() => void) | undefined;
	const stop = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() =>
				reject(
					new Error(`No answer within ${Math.round(timeoutMs / 1000)} s.`),
				),
			timeoutMs,
		);
		const signal = options.signal;
		if (!signal) return;
		onAbort = () =>
			reject(
				signal.reason instanceof Error
					? signal.reason
					: new Error(String(signal.reason ?? "aborted")),
			);
		if (signal.aborted) onAbort();
		else signal.addEventListener("abort", onAbort, { once: true });
	});
	stop.catch(() => {});
	try {
		await Promise.race([client.connect(transport), stop]);
		if (options.timeout === "connect") clearTimeout(timer);
		return await Promise.race([work(client), stop]);
	} finally {
		clearTimeout(timer);
		if (onAbort) options.signal?.removeEventListener("abort", onAbort);
		await client.close().catch(() => {});
	}
}

export function toolInfo(tool: {
	name: string;
	description?: string;
	inputSchema: unknown;
	outputSchema?: unknown;
}): McpToolInfo {
	return {
		name: tool.name,
		description: tool.description ?? null,
		inputSchema:
			tool.inputSchema && typeof tool.inputSchema === "object"
				? (tool.inputSchema as Record<string, unknown>)
				: { type: "object" },
		...(tool.outputSchema && typeof tool.outputSchema === "object"
			? { outputSchema: tool.outputSchema as Record<string, unknown> }
			: {}),
	};
}

type AnyToolResult = Partial<
	Pick<CallToolResult, "content" | "structuredContent" | "isError">
> & { toolResult?: unknown };

export function toolResultText(result: AnyToolResult): string {
	if (!result.content) {
		return result.toolResult === undefined
			? ""
			: typeof result.toolResult === "string"
				? result.toolResult
				: JSON.stringify(result.toolResult);
	}
	return result.content
		.flatMap((part) => (part.type === "text" ? [part.text] : []))
		.join("\n");
}

export async function callMcpTool(
	client: Client,
	name: string,
	args: Record<string, unknown>,
	options?: RequestOptions,
): Promise<McpToolCall> {
	const result = await client.callTool({ name, arguments: args }, options);
	return toolCallOf(result);
}

export function toolCallOf(result: AnyToolResult): McpToolCall {
	const structured = result.structuredContent;
	return {
		text: toolResultText(result),
		structuredContent: isRecord(structured) ? structured : null,
		isError: result.isError === true,
	};
}
