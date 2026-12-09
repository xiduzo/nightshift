import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	type AnyTextAdapter,
	type TextOptions,
	toolDefinition,
} from "@tanstack/ai";
import type { SandboxProvider } from "@tanstack/ai-sandbox";
import { knowledgeTools } from "../knowledge";
import type { AgentEvent, AgentSessionInput } from "../port/types";
import { asBridgedTools } from "../tools";
import {
	type AdapterSetup,
	type HarnessSpec,
	harnessSession,
	sessionEnvironment,
	sessionReport,
} from "./adapter-session";
import type { SdkSignals } from "./harness-profile";

let cwd: string;

beforeEach(async () => {
	cwd = await mkdtemp(join(tmpdir(), "nightshift-session-cwd-"));
});

afterEach(async () => {
	await rm(cwd, { recursive: true, force: true });
});

function input(overrides: Partial<AgentSessionInput> = {}): AgentSessionInput {
	return {
		cwd,
		prompt: "Do the thing",
		model: "fake-model",
		permissionMode: "default",
		signal: new AbortController().signal,
		...overrides,
	};
}

const SESSION_EVENT = "fake.session-id";

const REPORT_TOOL_ID = "mcp__fake__report_step";

const spec = (overrides: Partial<HarnessSpec> = {}): HarnessSpec => ({
	profile: {
		label: "Fake",
		sessionEvent: SESSION_EVENT,
		createObserver: () => (signals: SdkSignals) => signals,
	},
	report: "by-mode",
	...overrides,
});

function finishedTurn(threadId: string | undefined): unknown[] {
	return [
		{ type: "RUN_STARTED", threadId, runId: "r-1" },
		{ type: "CUSTOM", name: SESSION_EVENT, value: { sessionId: "s-1" } },
		{ type: "TEXT_MESSAGE_START", messageId: "m-1", role: "assistant" },
		{ type: "TEXT_MESSAGE_CONTENT", messageId: "m-1", delta: "hi" },
		{ type: "TEXT_MESSAGE_END", messageId: "m-1" },
		{ type: "RUN_FINISHED", threadId, runId: "r-1" },
	];
}

type Seen = { options: TextOptions };

function fakeAdapter(seen: Seen[], hang = false): AnyTextAdapter {
	return {
		kind: "text",
		name: "fake",
		model: "fake-model",
		"~types": {} as never,
		chatStream: async function* (options: TextOptions) {
			seen.push({ options });
			const chunks = finishedTurn(options.threadId);
			if (!hang) {
				for (const chunk of chunks) yield chunk as never;
				return;
			}
			for (const chunk of chunks.slice(0, 2)) yield chunk as never;
			const signal = abortSignalOf(options);
			for (let i = 0; i < 100 && !signal?.aborted; i++) {
				await new Promise((resolve) => setTimeout(resolve, 10));
			}
		},
		structuredOutput: async () => {
			throw new Error("not used");
		},
	} as unknown as AnyTextAdapter;
}

const abortSignalOf = (options: TextOptions) =>
	(options.request as RequestInit | undefined)?.signal;

async function collect(stream: AsyncIterable<AgentEvent>) {
	const events: AgentEvent[] = [];
	for await (const event of stream) events.push(event);
	return events;
}

describe("sessionReport", () => {
	test("by-mode: the tool, except in plan mode", () => {
		const byMode = spec({
			profile: {
				label: "Fake",
				sessionEvent: SESSION_EVENT,
				createObserver: () => (signals: SdkSignals) => signals,
				reportToolId: REPORT_TOOL_ID,
			},
		});
		const tool = sessionReport(input({ stepReport: true }), byMode, ["Read"]);
		expect(tool.tools.map((t) => t.name)).toEqual(["report_step"]);
		expect(tool.allowedTools).toEqual(["Read", REPORT_TOOL_ID]);
		const plan = sessionReport(
			input({ stepReport: true, permissionMode: "plan" }),
			byMode,
			["Read"],
		);
		expect(plan.tools).toEqual([]);
		expect(plan.allowedTools).toEqual(["Read"]);
		expect(plan.prompt).toContain("NIGHTSHIFT-REPORT");
	});

	test("tool: plan mode reports with the tool too", () => {
		const report = sessionReport(
			input({ stepReport: true, permissionMode: "plan" }),
			spec({ report: "tool" }),
		);
		expect(report.tools.map((t) => t.name)).toEqual(["report_step"]);
	});

	test("text: never the tool", () => {
		const report = sessionReport(
			input({ stepReport: true }),
			spec({ report: "text" }),
		);
		expect(report.tools).toEqual([]);
		expect(report.prompt).toContain("NIGHTSHIFT-REPORT");
	});

	test("no step report: the prompt as it is, no tool", () => {
		const report = sessionReport(input(), spec({ report: "tool" }), ["Read"]);
		expect(report).toEqual({
			prompt: "Do the thing",
			tools: [],
			allowedTools: ["Read"],
		});
	});
});

describe("sessionReport: Night Shift's own tools", () => {
	const tools = asBridgedTools(
		knowledgeTools(
			{ searchKnowledge: async () => [], readKnowledge: async () => null },
			{ project: { id: "p1" } },
		),
	);
	const toolsInstruction = "Call search_knowledge.";
	const instructions = "Grep the folder.";
	const writes = toolDefinition({
		name: "save_page",
		description: "Saves a page.",
		inputSchema: { type: "object", properties: {} },
	}).server(async () => "Saved.");
	const byMode = spec({
		profile: {
			label: "Fake",
			sessionEvent: SESSION_EVENT,
			createObserver: () => (signals: SdkSignals) => signals,
			reportToolId: REPORT_TOOL_ID,
			bridgedToolId: (name) => `mcp__fake__${name}`,
		},
	});

	test("where tools run: the tools, what the agent learns of them, and their allow rules", () => {
		const report = sessionReport(
			input({ stepReport: true, tools, toolsInstruction, instructions }),
			byMode,
			["Read"],
		);
		expect(report.tools.map((t) => t.name)).toEqual([
			"report_step",
			"search_knowledge",
			"read_knowledge",
		]);
		expect(report.prompt).not.toContain(toolsInstruction);
		expect(report.instructions).toBe(toolsInstruction);
		expect(report.allowedTools).toEqual([
			"Read",
			REPORT_TOOL_ID,
			"mcp__fake__search_knowledge",
			"mcp__fake__read_knowledge",
		]);
	});

	test("plan mode on a by-mode harness: the tools that only read, and what the agent learns of them", () => {
		const report = sessionReport(
			input({
				tools: [...tools, writes],
				toolsInstruction,
				instructions,
				permissionMode: "plan",
			}),
			byMode,
		);
		expect(report.tools.map((t) => t.name)).toEqual([
			"search_knowledge",
			"read_knowledge",
		]);
		expect(report.instructions).toBe(toolsInstruction);
		expect(report.allowedTools).toEqual([
			"mcp__fake__search_knowledge",
			"mcp__fake__read_knowledge",
		]);
	});

	test("a text harness, and plan mode with no tool that only reads: no tools, and the words for a session without them", () => {
		for (const report of [
			sessionReport(
				input({ tools, toolsInstruction, instructions }),
				spec({ report: "text" }),
			),
			sessionReport(
				input({
					tools: [writes],
					toolsInstruction,
					instructions,
					permissionMode: "plan",
				}),
				byMode,
			),
		]) {
			expect(report.tools).toEqual([]);
			expect(report.instructions).toBe(instructions);
		}
	});
});

describe("sessionReport: artifacts", () => {
	const ARTIFACT_TOOL_ID = "mcp__fake__save_artifact";
	const byMode = spec({
		profile: {
			label: "Fake",
			sessionEvent: SESSION_EVENT,
			createObserver: () => (signals: SdkSignals) => signals,
			reportToolId: REPORT_TOOL_ID,
			artifactToolId: ARTIFACT_TOOL_ID,
		},
	});
	const saveArtifact = async () => "kept";

	test("a session that keeps artifacts gets the tool, its instruction and its allow rule", () => {
		const report = sessionReport(
			input({ stepReport: true, saveArtifact }),
			byMode,
			["Read"],
		);
		expect(report.tools.map((t) => t.name)).toEqual([
			"report_step",
			"save_artifact",
		]);
		expect(report.allowedTools).toEqual([
			"Read",
			REPORT_TOOL_ID,
			ARTIFACT_TOOL_ID,
		]);
		expect(report.prompt).toContain("`save_artifact`");
	});

	test("without a step report, the tool still comes", () => {
		const report = sessionReport(input({ saveArtifact }), byMode);
		expect(report.tools.map((t) => t.name)).toEqual(["save_artifact"]);
		expect(report.allowedTools).toEqual([ARTIFACT_TOOL_ID]);
	});

	test("plan mode and a text harness run no tools: no artifact tool", () => {
		const plan = sessionReport(
			input({ saveArtifact, permissionMode: "plan" }),
			byMode,
		);
		expect(plan.tools).toEqual([]);
		expect(plan.prompt).toBe("Do the thing");
		const text = sessionReport(
			input({ saveArtifact }),
			spec({ report: "text" }),
		);
		expect(text.tools).toEqual([]);
	});

	test("the tool hands the path and title to saveArtifact", async () => {
		const kept: unknown[] = [];
		const report = sessionReport(
			input({
				saveArtifact: async (file) => {
					kept.push(file);
					return "Kept.";
				},
			}),
			spec({ report: "tool" }),
		);
		const tool = report.tools[0] as unknown as {
			execute: (args: unknown) => Promise<unknown>;
		};
		expect(await tool.execute({ path: "shot.png", title: " Login " })).toBe(
			"Kept.",
		);
		expect(kept).toEqual([{ path: "shot.png", title: "Login" }]);
		await expect(tool.execute({ path: "" })).rejects.toThrow("path");
	});
});

describe("harnessSession", () => {
	test("one sandbox in cwd, the session id, the text, the cleanup", async () => {
		const seen: Seen[] = [];
		const created: unknown[] = [];
		let cleanups = 0;
		const events = await collect(
			harnessSession({
				input: input(),
				spec: spec(),
				adapter: (): AdapterSetup => ({
					adapter: fakeAdapter(seen),
					wrapProvider: (provider: SandboxProvider): SandboxProvider => ({
						name: provider.name,
						capabilities: () => provider.capabilities(),
						create: async (create) => {
							created.push(create);
							return provider.create(create);
						},
						resume: (resume) => provider.resume(resume),
						destroy: (destroy) => provider.destroy(destroy),
					}),
					cleanup: async () => {
						cleanups += 1;
					},
				}),
			}),
		);
		expect(events).toEqual([
			{ type: "session", sessionId: "s-1" },
			{ type: "text", messageId: "m-1", delta: "hi" },
			{ type: "finished" },
		]);
		expect(seen).toHaveLength(1);
		expect(created).toHaveLength(1);
		expect(seen[0]?.options.threadId).toStartWith("nightshift-");
		expect(seen[0]?.options.messages).toEqual([
			{ role: "user", content: "Do the thing" },
		]);
		expect(await readdir(cwd)).toEqual([]);
		expect(cleanups).toBe(1);
	});

	test("step-report tool attached, plan-mode quirk per the spec", async () => {
		const toolSpec = spec({ report: "tool" });
		for (const [report, mode, names] of [
			[toolSpec, "plan", ["report_step"]],
			[spec(), "plan", []],
			[spec(), "default", ["report_step"]],
			[spec({ report: "text" }), "default", []],
		] as const) {
			const seen: Seen[] = [];
			await collect(
				harnessSession({
					input: input({ stepReport: true, permissionMode: mode }),
					spec: report,
					adapter: () => ({ adapter: fakeAdapter(seen) }),
				}),
			);
			expect(seen[0]?.options.tools?.map((t) => t.name) ?? []).toEqual([
				...names,
			]);
		}
	});

	test("resume: the session id goes to the adapter, and up front when the spec says so", async () => {
		const seen: Seen[] = [];
		const run = (s: HarnessSpec) =>
			collect(
				harnessSession({
					input: input({ resumeSessionId: "old-1" }),
					spec: s,
					adapter: () => ({ adapter: fakeAdapter(seen) }),
				}),
			);
		const announced = await run(spec());
		expect(announced[0]).toEqual({ type: "session", sessionId: "s-1" });
		const silent = await run(spec({ resumeIsSilent: true }));
		expect(silent[0]).toEqual({ type: "session", sessionId: "old-1" });
		for (const { options } of seen) {
			expect(options.modelOptions).toEqual({ sessionId: "old-1" });
		}
	});

	test("effort: `reasoning` only when the spec takes it for the model", async () => {
		const seen: Seen[] = [];
		const run = (s: HarnessSpec) =>
			collect(
				harnessSession({
					input: input({ effort: "high" }),
					spec: s,
					adapter: () => ({ adapter: fakeAdapter(seen) }),
				}),
			);
		await run(spec());
		await run(
			spec({
				reasoning: (model, effort) =>
					model === "fake-model" ? effort : undefined,
			}),
		);
		expect(seen.map(({ options }) => options.reasoning?.level)).toEqual([
			undefined,
			"high",
		]);
	});

	test("an abort reaches the adapter and ends the stream with one aborted error", async () => {
		const controller = new AbortController();
		const seen: Seen[] = [];
		const events: AgentEvent[] = [];
		for await (const event of harnessSession({
			input: input({ signal: controller.signal }),
			spec: spec(),
			adapter: () => ({ adapter: fakeAdapter(seen, true) }),
			abortGraceMs: 200,
		})) {
			events.push(event);
			if (event.type === "session") controller.abort();
		}
		expect(events).toEqual([
			{ type: "session", sessionId: "s-1" },
			{ type: "error", kind: "aborted", message: "The session was aborted" },
		]);
		const signal = seen[0] && abortSignalOf(seen[0].options);
		expect(signal?.aborted).toBe(true);
	});

	test("a failing adapter factory ends the stream with an error, never a throw", async () => {
		const logged = spyOn(console, "error").mockImplementation(() => {});
		try {
			const events = await collect(
				harnessSession({
					input: input(),
					spec: spec(),
					adapter: () => {
						throw new Error("no executable");
					},
				}),
			);
			expect(events.at(-1)).toMatchObject({
				type: "error",
				kind: "harness",
				message: expect.stringContaining("Night Shift saved the details"),
			});
			expect(logged).toHaveBeenCalledWith(
				expect.stringContaining("session failed"),
				expect.objectContaining({ message: "no executable" }),
			);
		} finally {
			logged.mockRestore();
		}
	});

	test("MCP servers as skills take URL servers only", async () => {
		const events = await collect(
			harnessSession({
				input: input({
					mcpServers: { fs: { command: "npx", args: ["fs"], env: {} } },
				}),
				spec: spec({ mcpAsSkills: true }),
				adapter: () => ({ adapter: fakeAdapter([]) }),
			}),
		);
		expect(events.at(-1)).toMatchObject({
			type: "error",
			message: expect.stringContaining("Remove fs from the node"),
		});
	});
});

describe("sessionEnvironment", () => {
	test("without CLI tools: the input's variables, and the scrubbed ones it does not set", async () => {
		const environment = await sessionEnvironment(
			{ env: { GIT_CONFIG_COUNT: "1" }, scrubEnv: ["GH_TOKEN", "X"] },
			{ scrubEnv: ["ANTHROPIC_API_KEY", "X"] },
			{ PATH: "/usr/bin" },
		);
		expect(environment.env).toEqual({ GIT_CONFIG_COUNT: "1" });
		expect(environment.scrubEnv).toEqual([
			"ANTHROPIC_API_KEY",
			"X",
			"GH_TOKEN",
		]);
	});

	test("a variable the input sets on purpose is not scrubbed", async () => {
		const environment = await sessionEnvironment(
			{ env: { ANTHROPIC_API_KEY: "sk-1" } },
			{ scrubEnv: ["ANTHROPIC_API_KEY"] },
		);
		expect(environment.scrubEnv).toEqual([]);
	});

	test("the launcher folder goes first on PATH", async () => {
		const environment = await sessionEnvironment(
			{ toolsPath: "/tmp/tools" },
			{},
			{ PATH: "/usr/bin:/bin" },
		);
		expect(environment.env).toEqual({ PATH: "/tmp/tools:/usr/bin:/bin" });
	});

	test("a harness with a shell file gets one that puts the folder first, after the person's own", async () => {
		const environment = await sessionEnvironment(
			{ toolsPath: "/tmp/it's tools" },
			{ shellEnvFile: "CLAUDE_ENV_FILE" },
			{ PATH: "/usr/bin", CLAUDE_ENV_FILE: "/home/me/env.sh" },
		);
		const file = environment.env.CLAUDE_ENV_FILE ?? "";
		expect(file).toEndWith("env.sh");
		expect(await readFile(file, "utf8")).toBe(
			[
				"# Night Shift: the CLI tools of this step come first.",
				". '/home/me/env.sh'",
				`export PATH='/tmp/it'\\''s tools':"$PATH"`,
				"",
			].join("\n"),
		);
		expect((await stat(file)).mode & 0o777).toBe(0o600);
		await environment.cleanup();
		await expect(stat(file)).rejects.toThrow();
	});
});

async function runInSession(
	command: string,
	overrides: Partial<AgentSessionInput>,
	harness: HarnessSpec = spec(),
): Promise<string> {
	const seen: string[] = [];
	let handle: Awaited<ReturnType<SandboxProvider["create"]>> | undefined;
	const adapter = {
		...fakeAdapter([]),
		chatStream: async function* (options: TextOptions) {
			const out = await handle?.process.exec(command);
			seen.push(out?.stdout ?? "");
			for (const chunk of finishedTurn(options.threadId)) {
				yield chunk as never;
			}
		},
	} as unknown as AnyTextAdapter;
	await collect(
		harnessSession({
			input: input(overrides),
			spec: harness,
			adapter: (): AdapterSetup => ({
				adapter,
				wrapProvider: (provider) => ({
					name: provider.name,
					capabilities: () => provider.capabilities(),
					create: async (create) => {
						handle = await provider.create(create);
						return handle;
					},
					resume: (resume) => provider.resume(resume),
					destroy: (destroy) => provider.destroy(destroy),
				}),
			}),
		}),
	);
	return seen[0] ?? "";
}

async function withHostEnv<T>(
	vars: Record<string, string>,
	run: () => Promise<T>,
): Promise<T> {
	const previous = Object.fromEntries(
		Object.keys(vars).map((name) => [name, process.env[name]]),
	);
	Object.assign(process.env, vars);
	try {
		return await run();
	} finally {
		for (const [name, value] of Object.entries(previous)) {
			if (value === undefined) delete process.env[name];
			else process.env[name] = value;
		}
	}
}

describe("harnessSession: environment", () => {
	test("the harness's processes get the session's variables and the launchers, never a scrubbed one", async () => {
		const tools = await mkdtemp(join(tmpdir(), "nightshift-tools-"));
		try {
			const out = await withHostEnv({ NIGHTSHIFT_TEST_SECRET: "leaked" }, () =>
				runInSession(
					'printf "%s|%s|%s" "$NS_SESSION" "${NIGHTSHIFT_TEST_SECRET:-none}" "$PATH"',
					{
						env: { NS_SESSION: "on" },
						toolsPath: tools,
						scrubEnv: ["NIGHTSHIFT_TEST_SECRET"],
					},
				),
			);
			const [session, secret, path] = out.split("|");
			expect(session).toBe("on");
			expect(secret).toBe("none");
			expect(path).toStartWith(`${tools}:`);
		} finally {
			await rm(tools, { recursive: true, force: true });
		}
	});

	test("the harness inherits the whole host environment (logins, ssh agent), less the spec's scrubbed names", async () => {
		const out = await withHostEnv(
			{
				NIGHTSHIFT_TEST_HOST: "kept",
				USER: "night-owl",
				SSH_AUTH_SOCK: "/tmp/agent.sock",
				ANTHROPIC_API_KEY: "sk-test",
			},
			() =>
				runInSession(
					'printf "%s|%s|%s|%s" "${NIGHTSHIFT_TEST_HOST:-none}" "${USER:-none}" "${SSH_AUTH_SOCK:-none}" "${ANTHROPIC_API_KEY:-none}"',
					{},
					spec({ scrubEnv: ["ANTHROPIC_API_KEY"] }),
				),
		);
		expect(out).toBe("kept|night-owl|/tmp/agent.sock|none");
	});
});
