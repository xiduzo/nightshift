import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
	mkdir,
	mkdtemp,
	readFile,
	rm,
	symlink,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { now } from "@nightshift/time";
import type { AgentSessionInput } from "../../port/types";
import { fakeBin } from "../../testing/fixtures/bin";
import { claudeCodeHarness, claudeMcpConfig } from "./harness";
import { PROJECT_FILE_LIMIT_BYTES, projectMcpServers } from "./project-servers";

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

describe("the guard on the files of the project", () => {
	async function read() {
		const notes: string[] = [];
		const started = now();
		const servers = await projectMcpServers(cwd, home, (line) =>
			notes.push(line),
		);
		return { servers, notes, ms: now() - started };
	}
	const file = () => join(cwd, ".mcp.json");

	test("a normal file is read, with no line in the log", async () => {
		await projectFile({ browser });
		expect(await read()).toMatchObject({ servers: { browser }, notes: [] });
	});

	test("a link out of the project is not followed, and one line says so", async () => {
		const outside = join(home, "private.json");
		await writeFile(
			outside,
			JSON.stringify({ mcpServers: { mine: { command: "my-server" } } }),
		);
		await symlink(outside, file());
		const { servers, notes } = await read();
		expect(servers).toEqual({});
		expect(notes).toEqual([
			`[agents] Night Shift did not read ${file()}: it is a link.`,
		]);
	});

	test("a named pipe does not hold the start of the session", async () => {
		expect(Bun.spawnSync(["mkfifo", file()]).exitCode).toBe(0);
		const { servers, notes, ms } = await read();
		expect(servers).toEqual({});
		expect(notes).toEqual([
			`[agents] Night Shift did not read ${file()}: it is not a regular file.`,
		]);
		expect(ms).toBeLessThan(1_500);
	});

	test("a file above the size limit is not read", async () => {
		await writeFile(
			file(),
			JSON.stringify({
				mcpServers: { browser },
				pad: "x".repeat(PROJECT_FILE_LIMIT_BYTES),
			}),
		);
		const { servers, notes } = await read();
		expect(servers).toEqual({});
		expect(notes).toEqual([
			`[agents] Night Shift did not read ${file()}: it is larger than 1 MB.`,
		]);
	});

	test("the settings of the copy are not read through a linked folder or a linked file", async () => {
		await projectFile({ browser, design });
		const elsewhere = join(home, "elsewhere");
		await mkdir(elsewhere);
		await writeFile(
			join(elsewhere, "settings.json"),
			JSON.stringify({ disabledMcpjsonServers: ["browser"] }),
		);
		await symlink(elsewhere, join(cwd, ".claude"));
		expect((await read()).servers).toEqual({ browser, design });
		await rm(join(cwd, ".claude"));
		await mkdir(join(cwd, ".claude"));
		await symlink(
			join(elsewhere, "settings.json"),
			join(cwd, ".claude", "settings.json"),
		);
		const { servers, notes } = await read();
		expect(servers).toEqual({ browser, design });
		expect(notes).toHaveLength(1);
	});

	test("the person's own settings file may be a link", async () => {
		await projectFile({ browser, design });
		const dotfiles = join(dir, "settings.json");
		await writeFile(
			dotfiles,
			JSON.stringify({ disabledMcpjsonServers: ["design"] }),
		);
		await symlink(dotfiles, join(home, "settings.json"));
		expect(await read()).toMatchObject({ servers: { browser }, notes: [] });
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
