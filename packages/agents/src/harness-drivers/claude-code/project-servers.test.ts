import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentSessionInput } from "../../port/types";
import { fakeBin } from "../../testing/fixtures/bin";
import { claudeCodeHarness, claudeMcpConfig } from "./harness";
import { projectMcpServers } from "./project-servers";

let dir: string;
let cwd: string;
let home: string;
let ownConfigDir: string | undefined;

const browser = { command: "npx", args: ["browser-mcp"] };
const design = { type: "http", url: "https://design/mcp" };

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "nightshift-servers-"));
	cwd = await mkdtemp(join(tmpdir(), "nightshift-servers-cwd-"));
	home = await mkdtemp(join(tmpdir(), "nightshift-servers-home-"));
	ownConfigDir = process.env.CLAUDE_CONFIG_DIR;
	process.env.CLAUDE_CONFIG_DIR = home;
});

afterEach(async () => {
	if (ownConfigDir === undefined) delete process.env.CLAUDE_CONFIG_DIR;
	else process.env.CLAUDE_CONFIG_DIR = ownConfigDir;
	for (const path of [dir, cwd, home]) {
		await rm(path, { recursive: true, force: true });
	}
});

const projectFile = (servers: unknown) =>
	writeFile(join(cwd, ".mcp.json"), JSON.stringify({ mcpServers: servers }));

function input(overrides: Partial<AgentSessionInput> = {}): AgentSessionInput {
	return {
		cwd,
		prompt: "Do the thing",
		model: "haiku",
		permissionMode: "default",
		signal: new AbortController().signal,
		...overrides,
	};
}

async function flagsOf(overrides: Partial<AgentSessionInput>) {
	const claudeLog = join(dir, "claude.jsonl");
	const claude = await fakeBin(dir, "claude", "fake-claude", {
		FAKE_CLAUDE_LOG: claudeLog,
	});
	for await (const _ of claudeCodeHarness({ claudeExecutable: claude }).run(
		input(overrides),
	)) {
	}
	const run: {
		argv: string[];
		mcpConfigs: { mcpServers: Record<string, unknown> }[];
	} = JSON.parse((await readFile(claudeLog, "utf8")).trim());
	return {
		strict: run.argv.includes("--strict-mcp-config"),
		servers: run.mcpConfigs.flatMap((config) => Object.keys(config.mcpServers)),
		configs: run.mcpConfigs,
	};
}

describe("projectMcpServers", () => {
	test("the servers of the project's .mcp.json, as the project wrote them", async () => {
		await projectFile({ browser, design });
		expect(await projectMcpServers(cwd, home)).toEqual({ browser, design });
	});

	test("no file, a file that is not JSON, or one without servers: none", async () => {
		expect(await projectMcpServers(cwd, home)).toEqual({});
		await writeFile(join(cwd, ".mcp.json"), "{not json");
		expect(await projectMcpServers(cwd, home)).toEqual({});
		await writeFile(join(cwd, ".mcp.json"), JSON.stringify({ servers: [] }));
		expect(await projectMcpServers(cwd, home)).toEqual({});
	});

	test("an entry that is not an object is left out", async () => {
		await projectFile({ browser, broken: "npx", none: null });
		expect(await projectMcpServers(cwd, home)).toEqual({ browser });
	});

	test("a server that the person or the project turned off stays off", async () => {
		await projectFile({ browser, design, docs: browser, files: browser });
		await mkdir(join(cwd, ".claude"));
		await writeFile(
			join(home, "settings.json"),
			JSON.stringify({ disabledMcpjsonServers: ["browser"] }),
		);
		await writeFile(
			join(cwd, ".claude", "settings.json"),
			JSON.stringify({ disabledMcpjsonServers: ["design"] }),
		);
		await writeFile(
			join(cwd, ".claude", "settings.local.json"),
			JSON.stringify({ disabledMcpjsonServers: ["docs", 4] }),
		);
		expect(await projectMcpServers(cwd, home)).toEqual({ files: browser });
	});
});

describe("claudeMcpConfig with the servers of the project", () => {
	test("a connection of the node wins over a project server of the same name", () => {
		expect(
			JSON.parse(
				claudeMcpConfig(
					{ design: { url: "https://node/mcp", headers: {} } },
					{ browser, design },
				),
			),
		).toEqual({
			mcpServers: {
				browser,
				design: { type: "http", url: "https://node/mcp", headers: {} },
			},
		});
	});

	test("a project server with the name of Night Shift's own server is left out", () => {
		expect(JSON.parse(claudeMcpConfig({}, { tanstack: browser }))).toEqual({
			mcpServers: {},
		});
	});
});

describe("the MCP servers of a Claude Code session", () => {
	test("a step: no server of the person, the project's servers and the node's connections", async () => {
		await projectFile({ browser });
		const flags = await flagsOf({
			stepReport: true,
			mcpServers: { docs: { url: "https://docs/mcp", headers: {} } },
		});
		expect(flags.strict).toBe(true);
		expect(flags.servers).toEqual(["browser", "docs", "tanstack"]);
		expect(flags.configs[0]?.mcpServers.browser).toEqual(browser);
	});

	test("a step whose node names no connection, in a project without servers: Night Shift's tools only", async () => {
		const flags = await flagsOf({ stepReport: true });
		expect(flags.strict).toBe(true);
		expect(flags.servers).toEqual(["tanstack"]);
	});

	test("a step with a text report and no tool gets no server at all", async () => {
		const flags = await flagsOf({ permissionMode: "plan", stepReport: true });
		expect(flags.strict).toBe(true);
		expect(flags.servers).toEqual([]);
	});

	test("a read-only session: Night Shift's tools only, also in a project with servers", async () => {
		await projectFile({ browser });
		const flags = await flagsOf({
			readOnly: true,
			stepReport: { outcome: false },
		});
		expect(flags.strict).toBe(true);
		expect(flags.servers).toEqual(["tanstack"]);
	});
});
