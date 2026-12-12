import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { fakeProcess } from "./fake-process";

type Call = { name: string; arguments: unknown };

const argv = process.argv.slice(2);
if (argv.includes("--version")) {
	process.stdout.write(
		`${process.env.FAKE_CLAUDE_VERSION ?? "2.1.314 (Claude Code)"}\n`,
	);
	process.exit(0);
}
if (argv.includes("--resume")) {
	const continued: Record<string, string> = JSON.parse(
		process.env.FAKE_CLAUDE_CONTINUED ?? "{}",
	);
	for (const [name, value] of Object.entries(continued)) {
		if (value === "") delete process.env[name];
		else process.env[name] = value;
	}
}
const prompt = await Bun.stdin.text();
await fakeProcess();

const resumeAt = argv.indexOf("--resume");
const resumed = resumeAt >= 0 ? argv[resumeAt + 1] : undefined;
const sessionId = resumed ?? "fake-claude-session";
const print = (message: unknown) =>
	process.stdout.write(`${JSON.stringify(message)}\n`);

print({
	type: "system",
	subtype: "init",
	session_id: sessionId,
	model: "fake-model",
	tools: [],
	mcp_servers: [],
});

function mcpConfigs(): { mcpServers: Record<string, unknown> }[] {
	const configs: { mcpServers: Record<string, unknown> }[] = [];
	for (let i = 0; i < argv.length; i++) {
		if (argv[i] !== "--mcp-config") continue;
		for (let j = i + 1; j < argv.length && !argv[j]?.startsWith("-"); j++) {
			configs.push(JSON.parse(readFileSync(argv[j] as string, "utf8")));
		}
	}
	return configs;
}

function bridge(): { url: string; headers: Record<string, string> } {
	for (const config of mcpConfigs()) {
		const server = config.mcpServers.tanstack;
		if (server)
			return server as { url: string; headers: Record<string, string> };
	}
	throw new Error("fake claude: no tanstack bridge in --mcp-config");
}

async function rpc(
	method: string,
	params: unknown,
	id: number,
): Promise<{
	error?: { message: string };
	result?: {
		content?: { text?: string }[];
		isError?: boolean;
		tools?: unknown[];
	};
}> {
	const { url, headers } = bridge();
	const response = await fetch(url, {
		method: "POST",
		headers: {
			...headers,
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
		},
		body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
	});
	const body = await response.text();
	const sse = response.headers
		.get("content-type")
		?.includes("text/event-stream");
	const data = sse
		? body
				.split("\n")
				.filter((line) => line.startsWith("data:"))
				.map((line) => line.slice(5).trim())
				.at(-1)
		: body;
	return JSON.parse(data ?? "{}");
}

const configs = mcpConfigs();
const tools = configs.some((config) => config.mcpServers.tanstack)
	? ((await rpc("tools/list", {}, 0)).result?.tools ?? [])
	: undefined;
const log = process.env.FAKE_CLAUDE_LOG;
if (log) {
	appendFileSync(
		log,
		`${JSON.stringify({
			argv,
			prompt,
			tools,
			mcpConfigs: configs,
			forwardSubagentText:
				process.env.CLAUDE_CODE_FORWARD_SUBAGENT_TEXT ?? null,
			otlpHeaders: process.env.OTEL_EXPORTER_OTLP_HEADERS ?? null,
		})}\n`,
	);
}

async function callTool(
	call: Call,
	id: number,
): Promise<{ text: string; isError: boolean }> {
	const message = await rpc(
		"tools/call",
		{ name: call.name, arguments: call.arguments },
		id,
	);
	if (message.error) return { text: message.error.message, isError: true };
	const text = (message.result?.content ?? [])
		.map((part: { text?: string }) => part.text ?? "")
		.join("");
	return { text, isError: message.result?.isError === true };
}

const messages: unknown[] = JSON.parse(
	process.env.FAKE_CLAUDE_MESSAGES ?? "[]",
);
for (const message of messages) print(message);

const calls: Call[] = JSON.parse(process.env.FAKE_CLAUDE_CALLS ?? "[]");
let id = 0;
for (const call of calls) {
	id++;
	const toolUseId = `toolu_fake_${id}`;
	print({
		type: "assistant",
		session_id: sessionId,
		parent_tool_use_id: null,
		message: {
			id: `msg_fake_${id}`,
			role: "assistant",
			content: [
				{
					type: "tool_use",
					id: toolUseId,
					name: `mcp__tanstack__${call.name}`,
					input: call.arguments,
				},
			],
		},
	});
	const result = await callTool(call, id);
	print({
		type: "user",
		session_id: sessionId,
		parent_tool_use_id: null,
		message: {
			role: "user",
			content: [
				{
					type: "tool_result",
					tool_use_id: toolUseId,
					content: result.text,
					is_error: result.isError,
				},
			],
		},
	});
}

const sleepMs = Number(process.env.FAKE_CLAUDE_SLEEP_MS ?? 0);
if (sleepMs > 0) await Bun.sleep(sleepMs);

const costState = process.env.FAKE_CLAUDE_COST_STATE;

function restoredCostUsd(): number {
	if (!resumed || !costState) return 0;
	try {
		const totals: Record<string, number> = JSON.parse(
			readFileSync(costState, "utf8"),
		);
		return totals[resumed] ?? 0;
	} catch {
		return 0;
	}
}

const callCostUsd = Number(process.env.FAKE_CLAUDE_COST_USD ?? 0.0012);
const totalCostUsd = restoredCostUsd() + callCostUsd;
if (costState) {
	writeFileSync(costState, JSON.stringify({ [sessionId]: totalCostUsd }));
}
const modelUsage = (costUSD: number) => ({ "fake-model": { costUSD } });

const apiError = process.env.FAKE_CLAUDE_RESULT_ERROR;
if (apiError !== undefined) {
	print({
		type: "assistant",
		session_id: sessionId,
		parent_tool_use_id: null,
		error: "unknown",
		message: {
			id: "msg_fake_api_error",
			role: "assistant",
			model: "<synthetic>",
			content: [{ type: "text", text: apiError }],
		},
	});
}
print({
	type: "result",
	subtype: "success",
	is_error: apiError !== undefined || process.env.FAKE_CLAUDE_IS_ERROR === "1",
	result: apiError ?? process.env.FAKE_CLAUDE_RESULT ?? "Done.",
	stop_reason: "end_turn",
	session_id: sessionId,
	total_cost_usd: totalCostUsd,
	usage: { input_tokens: 10, output_tokens: 5 },
	modelUsage: modelUsage(totalCostUsd),
	model_usage_since_last_result: modelUsage(callCostUsd),
});
