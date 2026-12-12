import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkAgent } from "./bound-assistant";
import { claudeCodeHarness } from "./harness-drivers";
import { fakeBin } from "./testing/fixtures/bin";

let dir: string;
let cwd: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "nightshift-assistant-"));
	cwd = await mkdtemp(join(tmpdir(), "nightshift-assistant-cwd-"));
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
	await rm(cwd, { recursive: true, force: true });
});

test("an assistant on Claude Code loads no MCP server of the person or the project", async () => {
	await writeFile(
		join(cwd, ".mcp.json"),
		JSON.stringify({ mcpServers: { browser: { command: "npx", args: [] } } }),
	);
	const claudeLog = join(dir, "claude.jsonl");
	const claude = await fakeBin(dir, "claude", "fake-claude", {
		FAKE_CLAUDE_LOG: claudeLog,
		FAKE_CLAUDE_MESSAGES: JSON.stringify([
			{
				type: "assistant",
				session_id: "fake-claude-session",
				parent_tool_use_id: null,
				message: {
					id: "msg_ready",
					role: "assistant",
					content: [{ type: "text", text: "Ready." }],
				},
			},
		]),
	});
	const check = await checkAgent({
		harness: claudeCodeHarness({ claudeExecutable: claude }),
		profile: { model: "haiku" },
		cwd,
		signal: new AbortController().signal,
	});
	expect(check).toEqual({ answered: true });
	const run: {
		argv: string[];
		mcpConfigs: { mcpServers: Record<string, unknown> }[];
	} = JSON.parse((await readFile(claudeLog, "utf8")).trim());
	expect(run.argv).toContain("--strict-mcp-config");
	expect(run.mcpConfigs).toEqual([]);
});
