import { describe, expect, test } from "bun:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import {
	FLOW_VERSION,
	type Flow,
	type FlowIssue,
	flowSchema,
	type ProjectFlowMap,
} from "@nightshift/flows";
import { iso } from "@nightshift/time";
import { utc } from "@nightshift/time/testing";
import { serveTools, terminalResources } from "../../../bound-assistant";
import type { TerminalPort } from "../../application/terminal-resources";
import type {
	TerminalGate,
	TerminalRunSummary,
} from "../../domain/terminal-runs";
import type { TerminalSchedule } from "../../domain/terminal-schedules";
import { terminalTools } from "./tanstack-terminal-tools";

const flow: Flow = flowSchema.parse({
	version: FLOW_VERSION,
	inputs: [{ name: "issue", type: "text" }],
	outputs: [],
	start: "build",
	nodes: [
		{
			id: "build",
			type: "agent",
			position: { x: 0, y: 0 },
			profile: { device: "mac", profile: "worker" },
			prompt: "Fix {{issue}}.",
		},
	],
	edges: [],
});

function fakePort(overrides: Partial<TerminalPort> = {}): TerminalPort & {
	saved: Record<string, ProjectFlowMap>;
	scheduled: Record<string, TerminalSchedule[]>;
} {
	const saved: Record<string, ProjectFlowMap> = {
		p1: { existing: flow },
		p2: {},
	};
	const scheduled: Record<string, TerminalSchedule[]> = { p1: [], p2: [] };
	return {
		saved,
		scheduled,
		schedules: async (projectId) => scheduled[projectId] ?? [],
		saveSchedules: async (projectId, schedules) => {
			scheduled[projectId] = schedules.map((schedule) => ({
				...schedule,
				nextAt: utc(2026, 11, 17, 10, 30),
				last: null,
				issues: [],
			}));
			return [];
		},
		nextTimes: async (cron) =>
			cron === "bad"
				? { error: "Enter five fields.", description: null, times: [] }
				: {
						error: null,
						description: "Every day at 11:30",
						times: [
							utc(2026, 11, 17, 10, 30),
							utc(2026, 11, 18, 10, 30),
							utc(2026, 11, 19, 10, 30),
						],
					},
		startAgain: async () => ({ id: "run-2", status: "running" }),
		secretNames: async () => new Set(["KNOWN"]),
		projects: async () => [
			{ id: "p1", name: "App", path: "/work/app" },
			{ id: "p2", name: "Site", path: "/work/site" },
		],
		flows: async (projectId) => ({ ...saved[projectId] }),
		profiles: async () => [
			{
				device: "mac",
				profile: "worker",
				name: "worker",
				deviceName: "MacBook",
				kind: "agent",
				harness: "claude-code",
				model: "sonnet",
			},
		],
		tools: async () => ({ clis: [], connections: [] }),
		skills: async () => [],
		place: async (projectId, name) => ({
			flows: { ...saved[projectId] },
			name,
			devices: [{ deviceId: "mac", profiles: [{ id: "worker" }] }],
			connections: [],
			cliTools: [],
			folder: true,
		}),
		saveFlow: async (projectId, name, next): Promise<FlowIssue[]> => {
			saved[projectId] = { ...saved[projectId], [name]: next };
			return [];
		},
		startRun: async () => ({ id: "run-1", status: "running" }),
		runs: async () => [],
		run: async () => null,
		stopRun: async () => {},
		gates: async () => [],
		answerGate: async () => {},
		searchKnowledge: async () => [],
		readKnowledge: async () => null,
		knowledgeFiles: async () => [],
		runLink: (id, step) =>
			`http://localhost:9/runs/${id}${step ? `?step=${step}` : ""}`,
		flowLink: (p, name) => `http://localhost:9/projects/${p}/flows/${name}`,
		...overrides,
	};
}

async function connect(
	port: TerminalPort,
	options: Parameters<typeof terminalTools>[1] = {},
) {
	const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
	await serveTools(
		terminalTools(port, options),
		{ name: "nightshift", version: "0" },
		serverEnd,
	);
	const client = new Client({ name: "test", version: "0" });
	await client.connect(clientEnd);
	const call = async (name: string, args: Record<string, unknown> = {}) => {
		const result = await client.callTool({ name, arguments: args });
		const content = result.content as { type: string; text: string }[];
		return {
			text: content.map((c) => c.text).join("\n"),
			isError: result.isError === true,
		};
	};
	return { client, call };
}

describe("nightshift mcp tools", () => {
	test("each tool has the hints of its tier: a write is marked before a client calls it", async () => {
		const { client } = await connect(fakePort());
		const hints = Object.fromEntries(
			(await client.listTools()).tools.map((t) => [t.name, t.annotations]),
		);
		expect(hints.list_runs).toEqual({
			readOnlyHint: true,
			destructiveHint: false,
		});
		expect(hints.stop_run).toEqual({
			readOnlyHint: false,
			destructiveHint: true,
		});
	});

	test("lists the terminal tool set: no draft, no proposal", async () => {
		const { client } = await connect(fakePort());
		const names = (await client.listTools()).tools.map((t) => t.name).sort();
		expect(names).toEqual([
			"answer_gate",
			"check_flow",
			"get_flow",
			"get_run",
			"list_flows",
			"list_profiles",
			"list_projects",
			"list_runs",
			"list_schedules",
			"list_tools",
			"needs_me",
			"read_knowledge",
			"remove_schedule",
			"save_flow",
			"save_schedule",
			"search_knowledge",
			"start_run",
			"stop_run",
		]);
	});

	test("list_tools gives the CLI tools, the connections and the project's skills in one answer", async () => {
		const { call } = await connect(
			fakePort({
				skills: async (projectId) => [
					{
						name: `review-${projectId}`,
						description: "Reviews",
						source: "project",
					},
				],
			}),
			{ project: "App" },
		);
		const listed = JSON.parse((await call("list_tools")).text);
		expect(listed).toEqual({
			clis: [],
			connections: [],
			skills: [
				{ name: "review-p1", description: "Reviews", source: "project" },
			],
		});
	});

	test("save_schedule adds a schedule and shows its next starts on its clock", async () => {
		const port = fakePort();
		const { call } = await connect(port, { project: "App" });
		const result = await call("save_schedule", {
			id: "daily",
			flow: "existing",
			cron: "30 11 * * *",
			time_zone: "Europe/Amsterdam",
		});
		const lines = result.text.split("\n");
		expect(lines.slice(0, 2)).toEqual([
			'Added the schedule "daily" of "App": it starts existing every day at 11:30.',
			"Next starts:",
		]);
		expect(lines.slice(2)).toHaveLength(3);
		for (const line of lines.slice(2)) {
			expect(line).toContain("11:30");
			expect(line).toEndWith("(Europe/Amsterdam)");
		}
		expect(
			port.scheduled.p1?.map((s) => [
				s.id,
				s.flow,
				s.cron,
				s.timeZone,
				s.enabled,
			]),
		).toEqual([["daily", "existing", "30 11 * * *", "Europe/Amsterdam", true]]);
		const listed = JSON.parse((await call("list_schedules")).text);
		expect(listed).toEqual([
			{
				id: "daily",
				flow: "existing",
				cron: "30 11 * * *",
				timeZone: "Europe/Amsterdam",
				enabled: true,
				next: "2026-12-17T10:30:00.000Z",
				last: null,
			},
		]);
	});

	test("save_schedule changes only the fields it is given, and remove_schedule removes it", async () => {
		const port = fakePort();
		const { call } = await connect(port, { project: "App" });
		await call("save_schedule", {
			id: "daily",
			flow: "existing",
			cron: "30 11 * * *",
		});
		const off = await call("save_schedule", { id: "daily", enabled: false });
		expect(off.text).toContain('Changed the schedule "daily" of "App"');
		expect(off.text).toContain("but it is off");
		expect(port.scheduled.p1?.[0]).toMatchObject({
			cron: "30 11 * * *",
			enabled: false,
		});
		expect((await call("remove_schedule", { id: "daily" })).text).toBe(
			'Removed the schedule "daily" of "App".',
		);
		expect(port.scheduled.p1).toEqual([]);
		expect((await call("remove_schedule", { id: "daily" })).text).toContain(
			'has no schedule "daily"',
		);
	});

	test("save_schedule refuses a new schedule without a cron line, and a cron line that does not read", async () => {
		const port = fakePort();
		const { call } = await connect(port, { project: "App" });
		const bare = await call("save_schedule", { id: "daily", flow: "existing" });
		expect(bare.isError).toBe(true);
		expect(bare.text).toContain("needs `flow` and `cron`");
		const bad = await call("save_schedule", {
			id: "daily",
			flow: "existing",
			cron: "bad",
		});
		expect(bad.text).toContain(
			"does not read: Enter five fields. Nothing changed.",
		);
		expect(port.scheduled.p1).toEqual([]);
	});

	test("save_schedule puts the schedules back when Night Shift finds an error in the new one", async () => {
		const port = fakePort();
		const saves: string[][] = [];
		const { call } = await connect(
			{
				...port,
				saveSchedules: async (projectId, schedules) => {
					saves.push(schedules.map((s) => s.id));
					await port.saveSchedules(projectId, schedules);
					return schedules.some((s) => s.id === "broken")
						? [
								{
									severity: "error",
									message: "The flow gone does not exist.",
									scheduleId: "broken",
								},
							]
						: [];
				},
			},
			{ project: "App" },
		);
		await call("save_schedule", {
			id: "daily",
			flow: "existing",
			cron: "30 11 * * *",
		});
		const result = await call("save_schedule", {
			id: "broken",
			flow: "gone",
			cron: "0 3 * * *",
		});
		expect(result.text).toBe(
			"Refused: the schedule has problems. Nothing changed.\n- The flow gone does not exist.",
		);
		expect(saves).toEqual([["daily"], ["daily", "broken"], ["daily"]]);
		expect(port.scheduled.p1?.map((s) => s.id)).toEqual(["daily"]);
	});

	test("start_run with again starts a failed run again", async () => {
		const asked: string[] = [];
		const { call } = await connect(
			fakePort({
				startAgain: async (runId) => {
					asked.push(runId);
					return { id: "run-2", status: "running" };
				},
			}),
			{ project: "App" },
		);
		const result = await call("start_run", { again: "run-1" });
		expect(asked).toEqual(["run-1"]);
		expect(result.text).toBe(
			"Started run run-1 again as run run-2 (running), with the finished steps that did not change. Follow it at http://localhost:9/runs/run-2",
		);
	});

	test("check_flow and save_flow name a secret that Night Shift does not have, and never ask for its value", async () => {
		const { call } = await connect(fakePort(), { project: "App" });
		const withSecrets = {
			...flow,
			nodes: [
				...flow.nodes,
				{
					id: "read",
					type: "command",
					position: { x: 300, y: 0 },
					command: "echo hi",
					secrets: ["KNOWN", "HA_TOKEN"],
				},
			],
		};
		const checked = (await call("check_flow", { flow: withSecrets })).text;
		expect(checked).toContain("Not set: HA_TOKEN.");
		expect(checked).toContain("Do not ask for the value.");
		expect(checked).not.toContain("KNOWN");
		const saved = (await call("save_flow", { name: "read", flow: withSecrets }))
			.text;
		expect(saved).toContain('Saved the flow "read"');
		expect(saved).toContain("Not set: HA_TOKEN.");
	});

	test("check_flow, save_flow and get_flow round trip in the folder's project", async () => {
		const port = fakePort();
		const { call } = await connect(port, { folder: "/work/site/src" });
		const fresh = { ...flow, description: "Fixes an issue" };
		expect((await call("check_flow", { flow: fresh })).text).toBe("No issues.");
		const saved = await call("save_flow", { name: "fix", flow: fresh });
		expect(saved.isError).toBe(false);
		expect(saved.text).toContain('Saved the flow "fix" in "Site"');
		expect(port.saved.p2?.fix?.description).toBe("Fixes an issue");
		const read = await call("get_flow", { name: "fix" });
		expect(JSON.parse(read.text).description).toBe("Fixes an issue");
		expect((await call("list_projects")).text).toContain('"current": true');
	});

	test("save_flow refuses a flow with errors and saves nothing", async () => {
		const port = fakePort();
		const { call } = await connect(port, { project: "App" });
		const broken = {
			...flow,
			nodes: [{ ...flow.nodes[0], profile: "nobody" }],
		};
		const result = await call("save_flow", { name: "broken", flow: broken });
		expect(result.text).toStartWith("Refused: the flow has errors.");
		expect(result.text).toContain("Pick the profile again.");
		expect(port.saved.p1?.broken).toBeUndefined();
		const notAFlow = await call("save_flow", { name: "x", flow: { a: 1 } });
		expect(notAFlow.text).toStartWith("Refused");
	});

	test("list_profiles names each profile with its device, and check_flow refuses a pair it does not list", async () => {
		const { call } = await connect(fakePort(), { project: "App" });
		const listed = JSON.parse((await call("list_profiles")).text);
		expect(listed).toEqual([
			expect.objectContaining({
				device: "mac",
				profile: "worker",
				deviceName: "MacBook",
			}),
		]);
		const elsewhere = {
			...flow,
			nodes: [
				{ ...flow.nodes[0], profile: { device: "le2316", profile: "worker" } },
			],
		};
		expect((await call("check_flow", { flow: elsewhere })).text).toContain(
			'There is no profile "worker" on the device "le2316". Use a device and a profile from list_profiles.',
		);
	});

	test("check_flow checks in the place of the project it works in", async () => {
		const asked: [string, string | undefined][] = [];
		const port = fakePort({
			place: async (projectId, name) => {
				asked.push([projectId, name]);
				return projectId === "p2"
					? {
							name,
							devices: [
								{
									deviceId: "mac",
									profiles: [{ id: "worker", permissionMode: "acceptEdits" }],
								},
							],
							folder: false,
						}
					: {};
			},
		});
		const { call } = await connect(port);
		const git = {
			...flow,
			nodes: [
				...flow.nodes,
				{
					id: "push",
					type: "command",
					position: { x: 0, y: 200 },
					command: "git push",
				},
			],
			edges: [{ id: "e1", from: "build", outcome: "pass", to: "push" }],
		};
		const check = async (project: string) =>
			(await call("check_flow", { project, flow: git, name: "ship" })).text;
		expect(await check("App")).toBe("No issues.");
		expect((await check("Site")).split("\n")).toEqual([
			expect.stringContaining(
				'- warning: The Agent node "build" runs in acceptEdits',
			),
			expect.stringContaining(
				'The command of the node "push" runs git in that empty folder',
			),
		]);
		expect(asked).toEqual([
			["p1", "ship"],
			["p2", "ship"],
		]);
	});

	test("list_projects says which project has no folder", async () => {
		const port = fakePort({
			projects: async () => [
				{ id: "p1", name: "App", path: "/work/app" },
				{ id: "p2", name: "Notes", path: null, folder: false },
			],
		});
		const { call } = await connect(port);
		const listed = JSON.parse((await call("list_projects")).text);
		expect(listed[0]).not.toHaveProperty("folder");
		expect(listed[1]).toMatchObject({ name: "Notes", folder: false });
	});

	test("without a project of the folder it asks for one", async () => {
		const { call } = await connect(fakePort(), { folder: "/elsewhere" });
		const result = await call("list_flows");
		expect(result.isError).toBe(true);
		expect(result.text).toContain("list_projects");
		const named = await call("list_flows", { project: "p1" });
		expect(named.text).toContain('"existing"');
	});

	test("start_run gives the run's id and its link", async () => {
		const { call } = await connect(fakePort(), { project: "p1" });
		const result = await call("start_run", {
			flow: "existing",
			inputs: { issue: "Fix the login" },
		});
		expect(result.text).toBe(
			'Started run run-1 of "existing" (running). Follow it at http://localhost:9/runs/run-1',
		);
	});

	test("a port that fails answers with its words as an error", async () => {
		const down =
			"Night Shift is not running on this computer. Start it, then try again.";
		const { call } = await connect(
			fakePort({
				projects: async () => {
					throw new Error(down);
				},
			}),
		);
		const result = await call("list_flows");
		expect(result).toEqual({ text: down, isError: true });
	});
});

const HOUR = 60 * 60_000;
const NOW = utc(2026, 9, 30, 8);

function summary(
	id: string,
	over: Partial<TerminalRunSummary> = {},
): TerminalRunSummary {
	return {
		id,
		flowName: "existing",
		title: `existing · ${id}`,
		status: "finished",
		reason: null,
		createdAt: NOW - HOUR,
		endedAt: NOW - HOUR / 2,
		cost: { usd: 1.5, estimated: false, missing: 0, calls: 2, basis: null },
		prUrl: null,
		...over,
	};
}

function gate(over: Partial<TerminalGate> = {}): TerminalGate {
	return {
		runId: "run-1",
		stepId: "step-1",
		projectId: "p1",
		projectName: "App",
		flowName: "existing",
		runTitle: "existing · login",
		question: "Merge the pull request?",
		choices: [
			{ name: "merge", description: "Merge it" },
			{ name: "change", needsNote: true },
		],
		urgency: "today",
		brief: { situation: null, background: [], recommendation: null },
		openedAt: NOW - 2 * HOUR,
		deadline: null,
		canAnswer: true,
		answerPending: false,
		...over,
	};
}

describe("the run tools of nightshift mcp", () => {
	test("list_runs filters by status and start time, with cost and pull request", async () => {
		const asked: unknown[] = [];
		const { call } = await connect(
			fakePort({
				runs: async (_project, query) => {
					asked.push(query);
					return [
						summary("new", {
							prUrl: "https://github.com/acme/app/pull/7",
							cost: {
								usd: 0.4,
								estimated: true,
								missing: 0,
								calls: 1,
								basis: "estimated",
							},
						}),
						summary("old", { createdAt: NOW - 30 * HOUR }),
					];
				},
			}),
			{ project: "p1", now: () => NOW },
		);
		const result = await call("list_runs", {
			status: ["finished", "failed"],
			since: "1d",
		});
		expect(asked).toEqual([{ limit: 10, statuses: ["finished", "failed"] }]);
		expect(JSON.parse(result.text)).toEqual([
			{
				id: "new",
				flowName: "existing",
				title: "existing · new",
				status: "finished",
				reason: null,
				createdAt: iso(NOW - HOUR),
				endedAt: iso(NOW - HOUR / 2),
				cost: "about $0.40",
				prUrl: "https://github.com/acme/app/pull/7",
			},
		]);
		const wrong = await call("list_runs", { status: "done" });
		expect(wrong.isError).toBe(true);
		expect(wrong.text).toContain("running, waiting, sleeping");
		const nothing = await call("list_runs", {
			since: "2026-10-30T07:59:00Z",
		});
		expect(nothing.text).toBe('The project "App" has no runs like that.');
	});

	test("get_run says the cost, the pull request and where to open it", async () => {
		const { call } = await connect(
			fakePort({
				run: async (_project, runId) => ({
					run: {
						id: runId,
						status: "finished",
						reason: null,
						inputs: { issue: "login" },
						flow,
						steps: [],
						failedStepId: null,
						transcript: [],
					},
					flowName: "existing",
					cost: {
						usd: 2,
						estimated: false,
						missing: 1,
						calls: 3,
						basis: "unknown",
					},
					prUrl: "https://github.com/acme/app/pull/7",
					report: null,
				}),
			}),
			{ project: "p1" },
		);
		const text = (await call("get_run", { run: "run-1" })).text;
		const lines = text.split("\n");
		const status = lines.findIndex((l) => l.startsWith("Status:"));
		expect(lines.slice(status, status + 4)).toEqual([
			"Status: finished",
			"Cost: at least $2.00",
			"Pull request: https://github.com/acme/app/pull/7",
			"Open it at http://localhost:9/runs/run-1",
		]);
		expect(text).not.toContain("## The report of the run");
	});

	test("list_runs and get_run say which run is a test run, and which steps stood in", async () => {
		const test = { pinned: ["fetch"], skipped: ["check"] };
		const { call } = await connect(
			fakePort({
				runs: async () => [summary("try", { test }), summary("real")],
				run: async (_project, runId) => ({
					run: {
						id: runId,
						status: "finished",
						reason: null,
						test,
						inputs: {},
						flow,
						steps: [
							{
								id: "s1",
								flow: null,
								nodeId: "fetch",
								nodeType: "command",
								visit: 1,
								outcome: "pass",
								error: null,
								note: null,
								test: "pinned",
							},
							{
								id: "s2",
								flow: null,
								nodeId: "check",
								nodeType: "decision",
								visit: 1,
								outcome: "pass",
								error: null,
								note: null,
								test: "skipped",
							},
						],
						failedStepId: null,
						transcript: [],
					},
					flowName: null,
					cost: { usd: 0, estimated: false, missing: 0, calls: 0, basis: null },
					prUrl: null,
					report: null,
				}),
			}),
			{ project: "p1", now: () => NOW },
		);
		const listed = JSON.parse((await call("list_runs")).text) as {
			id: string;
			testRun?: unknown;
		}[];
		expect(listed.map((run) => [run.id, run.testRun])).toEqual([
			["try", test],
			["real", undefined],
		]);
		expect(listed[1]).not.toHaveProperty("testRun");

		const text = (await call("get_run", { run: "try" })).text;
		expect(text).toContain(
			"Test run: a person started it from the editor. Its pinned and skipped nodes did not run. Pinned (each gave the output of a step of an earlier run): `fetch`. Skipped (each gave an outcome the person chose): `check`. Only its spend counts in the numbers of the project.",
		);
		expect(text).toContain(
			"- `fetch` (command): pass. pinned output: the node did not run",
		);
		expect(text).toContain(
			"- `check` (decision): pass. skipped: the node did not run",
		);
	});

	test("get_run ends with the run's report, and where to read the rest", async () => {
		const reportOf = (report: {
			text: string;
			partial?: boolean;
			cut?: boolean;
		}) =>
			fakePort({
				run: async (_project, runId) => ({
					run: {
						id: runId,
						status: "finished",
						reason: null,
						inputs: {},
						flow,
						steps: [],
						failedStepId: null,
						transcript: [],
					},
					flowName: "existing",
					cost: {
						usd: 0,
						estimated: false,
						missing: 0,
						calls: 0,
						basis: null,
					},
					prUrl: null,
					report: {
						stepId: "s9",
						partial: false,
						cut: false,
						...report,
					},
				}),
			});
		const whole = await connect(
			reportOf({ text: "## What is new\n\n- Two new sources\n" }),
			{ project: "p1" },
		);
		const text = (await whole.call("get_run", { run: "run-1" })).text;
		expect(text.endsWith("## What is new\n\n- Two new sources")).toBe(true);
		expect(text).toContain("## The report of the run");
		expect(text).not.toContain("Only the start");

		const long = await connect(
			reportOf({ text: `${"word ".repeat(2_000)}\nthe end`, cut: true }),
			{ project: "p1" },
		);
		const start = (await long.call("get_run", { run: "run-1" })).text;
		expect(start).not.toContain("the end");
		expect(start).toContain(
			"(Only the start of the report. Read all of it at http://localhost:9/runs/run-1?step=s9)",
		);
		expect(start).toContain(
			"(Night Shift kept the first 64 KB of this report.)",
		);

		const partial = await connect(
			reportOf({ text: "## What is new", partial: true }),
			{ project: "p1" },
		);
		expect((await partial.call("get_run", { run: "run-1" })).text).toContain(
			"(Only the start of the report.",
		);
	});

	test("stop_run stops now or after the step", async () => {
		const stops: unknown[] = [];
		const { call } = await connect(
			fakePort({
				stopRun: async (runId, when) => {
					stops.push([runId, when]);
				},
			}),
		);
		expect((await call("stop_run", { run: "run-1" })).text).toBe(
			"Night Shift stops run run-1 now.",
		);
		expect(
			(await call("stop_run", { run: "run-2", when: "after-step" })).text,
		).toBe("Run run-2 stops when the step that runs now ends.");
		expect((await call("stop_run", { run: "x", when: "later" })).isError).toBe(
			true,
		);
		expect(stops).toEqual([
			["run-1", "now"],
			["run-2", "after-step"],
		]);
	});

	test("needs_me lists the Gates that wait in every project, with their options", async () => {
		const { call } = await connect(
			fakePort({
				gates: async () => [
					gate({
						deadline: { at: NOW + HOUR, choose: "merge" },
						urgency: "now",
						brief: {
							situation: "The release waits for it.",
							background: [
								{ text: "The tests pass.", source: "CI" },
								{ text: "Two people reviewed it.", source: null },
							],
							recommendation: { option: "merge", reason: "It is green." },
						},
						choices: [
							{ name: "merge", description: "Merge it", impact: "It ships." },
							{ name: "change", needsNote: true },
						],
					}),
					gate({ runId: "run-2", projectId: "p2", projectName: "Site" }),
					gate({ runId: "run-3", answerPending: true }),
				],
			}),
			{ folder: "/work/app" },
		);
		const all = JSON.parse((await call("needs_me")).text);
		expect(all.map((g: { gate: string }) => g.gate)).toEqual([
			"run-1:step-1",
			"run-2:step-1",
		]);
		expect(all[0]).toEqual({
			gate: "run-1:step-1",
			project: "App",
			flow: "existing",
			run: "existing · login",
			urgency: "now",
			situation: "The release waits for it.",
			background: ["The tests pass. (source: CI)", "Two people reviewed it."],
			recommended: { option: "merge", reason: "It is green." },
			question: "Merge the pull request?",
			options: [
				{ option: "merge", description: "Merge it", impact: "It ships." },
				{ option: "change", needsNote: true },
			],
			waitingSince: iso(NOW - 2 * HOUR),
			deadline: `Night Shift chooses "merge" at ${iso(NOW + HOUR)} when nobody answers.`,
			open: "http://localhost:9/runs/run-1?step=step-1",
		});
		const site = JSON.parse((await call("needs_me", { project: "Site" })).text);
		expect(site.map((g: { gate: string }) => g.gate)).toEqual(["run-2:step-1"]);
	});

	test("answer_gate sends one of the Gate's options, with a note when it needs one", async () => {
		const answers: unknown[] = [];
		const { call } = await connect(
			fakePort({
				gates: async () => [gate(), gate({ runId: "run-2", canAnswer: false })],
				answerGate: async (answer) => {
					answers.push(answer);
				},
			}),
		);
		const done = await call("answer_gate", {
			gate: "run-1:step-1",
			option: "Merge",
		});
		expect(done).toEqual({
			text: 'Answered "merge" to the Gate of "existing · login". The run continues. Follow it at http://localhost:9/runs/run-1?step=step-1',
			isError: false,
		});
		const noNote = await call("answer_gate", {
			gate: "run-1:step-1",
			option: "change",
		});
		expect(noNote.isError).toBe(true);
		expect(noNote.text).toContain("needs a note");
		await call("answer_gate", {
			gate: "run-1:step-1",
			option: "change",
			note: " Rename the button. ",
		});
		const unknown = await call("answer_gate", {
			gate: "run-1:step-1",
			option: "ship",
		});
		expect(unknown.text).toBe(
			'"ship" is not an option of this Gate. Choose one of: "merge", "change".',
		);
		expect(
			(await call("answer_gate", { gate: "run-9:step-1", option: "merge" }))
				.text,
		).toBe(
			"This Gate does not wait anymore. Call needs_me for the Gates that wait.",
		);
		expect(
			(await call("answer_gate", { gate: "run-2:step-1", option: "merge" }))
				.text,
		).toContain("Your role in this Space does not let you answer Gates.");
		expect(
			(await call("answer_gate", { gate: "run-1", option: "x" })).text,
		).toBe("Give the Gate's id in `gate`, as needs_me gives it.");
		expect(answers).toEqual([
			{ runId: "run-1", stepId: "step-1", choice: "merge" },
			{
				runId: "run-1",
				stepId: "step-1",
				choice: "change",
				note: "Rename the button.",
			},
		]);
	});
});

describe("the knowledge tools", () => {
	test("search_knowledge gives the paths, titles, sections and excerpts in the folder's project", async () => {
		const asked: unknown[] = [];
		const { call } = await connect(
			fakePort({
				searchKnowledge: async (projectId, query, limit) => {
					asked.push({ projectId, query, limit });
					return [
						{
							path: "wiki/deploy.md",
							title: "Deploy",
							snippet: [
								{ text: "We ", match: false },
								{ text: "deploy", match: true },
								{ text: " at night.", match: false },
							],
						},
						{
							path: "docs/handbook.pdf",
							title: "Handbook",
							section: "Releases",
							line: 4,
							page: 7,
							snippet: [{ text: "Ship when the tests pass.", match: false }],
							found: ["meaning"],
							match: "meaning",
						},
					];
				},
			}),
			{ folder: "/work/site" },
		);
		const found = await call("search_knowledge", {
			query: " deploy ",
			limit: 99,
		});
		expect(found.isError).toBe(false);
		expect(JSON.parse(found.text)).toEqual([
			{
				path: "wiki/deploy.md",
				title: "Deploy",
				excerpt: "We **deploy** at night.",
			},
			{
				path: "docs/handbook.pdf",
				title: "Handbook",
				section: "Releases",
				page: 7,
				line: 4,
				match: "by meaning only",
				excerpt: "Ship when the tests pass.",
			},
		]);
		expect(asked).toEqual([{ projectId: "p2", query: "deploy", limit: 50 }]);
	});

	test("search_knowledge says when nothing matches, and asks for words", async () => {
		const { call } = await connect(fakePort(), { project: "App" });
		expect(
			(await call("search_knowledge", { query: "nothing" })).text,
		).toContain('No file in the knowledge of "App" matches "nothing"');
		expect((await call("search_knowledge", { query: " " })).isError).toBe(true);
	});

	test("read_knowledge gives the text, says when it is cut, and when there is no file", async () => {
		const { call } = await connect(
			fakePort({
				readKnowledge: async (_projectId, path, maxBytes) =>
					path === "big.md"
						? {
								path,
								title: "Big",
								text: "x".repeat(10),
								size: maxBytes * 3,
								truncated: true,
							}
						: path === "a.md"
							? { path, title: "A", text: "# A\n", size: 4, truncated: false }
							: null,
			}),
			{ project: "App" },
		);
		expect((await call("read_knowledge", { path: "a.md" })).text).toBe(
			"a.md: A\n\n# A\n",
		);
		expect((await call("read_knowledge", { path: "big.md" })).text).toContain(
			"The file is 192 KB. This is its first 64 KB.",
		);
		expect((await call("read_knowledge", { path: "gone.md" })).text).toContain(
			'has no file "gone.md"',
		);
	});

	test("read_knowledge reads from a hit's section, page or line, and says where it starts", async () => {
		const asked: unknown[] = [];
		const { call } = await connect(
			fakePort({
				readKnowledge: async (_projectId, path, _maxBytes, from) => {
					asked.push(from);
					return {
						path,
						title: "Guide",
						text: "## Backups\n\nEvery night.",
						size: 4096,
						truncated: false,
						...(from?.section === "Backups"
							? { from: { line: 9, page: null } }
							: from?.page
								? { from: { line: 3, page: from.page } }
								: {}),
					};
				},
			}),
			{ project: "App" },
		);
		expect(
			(await call("read_knowledge", { path: "g.md", section: " Backups " }))
				.text,
		).toBe(
			"g.md: Guide. The file is 4 KB. This is from line 9 to the end. The file ends here.\n\n## Backups\n\nEvery night.",
		);
		expect(
			(await call("read_knowledge", { path: "g.pdf", page: 2, line: 3 })).text,
		).toContain("This is from page 2, line 3. The file ends here.");
		expect(
			(await call("read_knowledge", { path: "g.md", section: "Releases" }))
				.text,
		).toContain('It has no section "Releases": this is its start.');
		expect(asked).toEqual([
			{ section: "Backups" },
			{ page: 2, line: 3 },
			{ section: "Releases" },
		]);
	});
});

describe("the knowledge as MCP resources", () => {
	async function connectResources(
		port: TerminalPort,
		options: { project?: string; folder?: string },
	) {
		const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
		await serveTools(
			terminalTools(port, options),
			{
				name: "nightshift",
				version: "0",
				resources: terminalResources(port, options),
			},
			serverEnd,
		);
		const client = new Client({ name: "test", version: "0" });
		await client.connect(clientEnd);
		return client;
	}

	test("lists the files of the folder's project, and reads one as read_knowledge does", async () => {
		const reads: unknown[] = [];
		const client = await connectResources(
			fakePort({
				knowledgeFiles: async (projectId) =>
					projectId === "p2"
						? [
								{ path: "wiki/Home page.md", size: 12 },
								{ path: "docs/handbook.pdf", size: 9000 },
							]
						: [{ path: "other.md", size: 1 }],
				readKnowledge: async (projectId, path, maxBytes) => {
					reads.push({ projectId, path, maxBytes });
					return path === "wiki/Home page.md"
						? {
								path,
								title: "Home",
								text: "# Home\n",
								size: 7,
								truncated: false,
							}
						: null;
				},
			}),
			{ folder: "/work/site" },
		);
		const { resources } = await client.listResources();
		expect(resources).toEqual([
			{
				uri: "nightshift://knowledge/p2/wiki/Home%20page.md",
				name: "wiki/Home page.md",
				title: "wiki/Home page.md (Site)",
				description: 'A file of the knowledge of "Site".',
				mimeType: "text/markdown",
				size: 12,
			},
			{
				uri: "nightshift://knowledge/p2/docs/handbook.pdf",
				name: "docs/handbook.pdf",
				title: "docs/handbook.pdf (Site)",
				description: 'A file of the knowledge of "Site".',
				mimeType: "text/plain",
				size: 9000,
			},
		]);
		const read = await client.readResource({
			uri: "nightshift://knowledge/p2/wiki/Home%20page.md",
		});
		expect(read.contents).toEqual([
			{
				uri: "nightshift://knowledge/p2/wiki/Home%20page.md",
				mimeType: "text/markdown",
				text: "# Home\n",
			},
		]);
		expect(reads).toEqual([
			{ projectId: "p2", path: "wiki/Home page.md", maxBytes: 1024 * 1024 },
		]);
		await expect(
			client.readResource({ uri: "nightshift://knowledge/p2/gone.md" }),
		).rejects.toThrow("Resource not found");
	});
});
