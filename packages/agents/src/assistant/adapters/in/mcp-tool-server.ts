import type {
	CallToolResult,
	Resource,
	Server,
	ToolAnnotations,
	Transport,
} from "@modelcontextprotocol/server";
import { messageOf } from "@nightshift/refusal";
import type { BridgedTool } from "../../../port";

type ToolServerInfo = {
	name: string;
	version: string;
	instructions?: string;
	resources?: ToolServerResources;
};

type ToolServerResources = {
	list(): Promise<Resource[]>;
	read(uri: string): Promise<{ text: string; mimeType: string } | null>;
};

const RESOURCE_NOT_FOUND = -32002;

type AnnotationsOf = (name: string) => ToolAnnotations | undefined;

const EMPTY_INPUT = { type: "object", properties: {} } as const;

async function toolServer(
	tools: readonly BridgedTool[],
	info: ToolServerInfo,
	annotationsOf: AnnotationsOf,
): Promise<Server> {
	const { ProtocolError, Server } = await import(
		"@modelcontextprotocol/server"
	);
	const { resources } = info;
	const server = new Server(
		{ name: info.name, version: info.version },
		{
			capabilities: { tools: {}, ...(resources ? { resources: {} } : {}) },
			...(info.instructions ? { instructions: info.instructions } : {}),
		},
	);
	if (resources) {
		server.setRequestHandler("resources/list", async () => ({
			resources: await resources.list(),
		}));
		server.setRequestHandler("resources/read", async (request) => {
			const { uri } = request.params;
			const read = await resources.read(uri).catch((error: unknown) => {
				throw new ProtocolError(RESOURCE_NOT_FOUND, messageOf(error), { uri });
			});
			if (!read) {
				throw new ProtocolError(RESOURCE_NOT_FOUND, "Resource not found", {
					uri,
				});
			}
			return { contents: [{ uri, mimeType: read.mimeType, text: read.text }] };
		});
	}
	const byName = new Map(tools.map((tool) => [tool.name, tool]));
	server.setRequestHandler("tools/list", () => ({
		tools: tools.map((tool) => ({
			name: tool.name,
			description: tool.description,
			annotations: annotationsOf(tool.name),
			inputSchema: (tool.inputSchema ?? EMPTY_INPUT) as {
				type: "object";
				[key: string]: unknown;
			},
		})),
	}));
	server.setRequestHandler(
		"tools/call",
		async (request): Promise<CallToolResult> => {
			const tool = byName.get(request.params.name);
			if (!tool?.execute) {
				return errorResult(`There is no tool ${request.params.name}.`);
			}
			try {
				const result = await tool.execute(request.params.arguments ?? {});
				return {
					content: [
						{
							type: "text",
							text:
								typeof result === "string" ? result : JSON.stringify(result),
						},
					],
				};
			} catch (error) {
				return errorResult(messageOf(error));
			}
		},
	);
	return server;
}

function errorResult(text: string): CallToolResult {
	return { content: [{ type: "text", text }], isError: true };
}

export const serveTools =
	(annotationsOf: AnnotationsOf) =>
	async (
		tools: readonly BridgedTool[],
		info: ToolServerInfo,
		transport?: Transport,
	): Promise<Server> => {
		const server = await toolServer(tools, info, annotationsOf);
		const { StdioServerTransport } = await import(
			"@modelcontextprotocol/server/stdio"
		);
		await server.connect(transport ?? new StdioServerTransport());
		return server;
	};

export const answerTools =
	(annotationsOf: AnnotationsOf) =>
	async (
		tools: readonly BridgedTool[],
		info: ToolServerInfo,
		request: Request,
	): Promise<Response> => {
		const { createMcpHandler } = await import("@modelcontextprotocol/server");
		return createMcpHandler(() => toolServer(tools, info, annotationsOf)).fetch(
			request,
		);
	};
