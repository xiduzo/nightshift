import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { now } from "@nightshift/time";
import type { AgentEvent, AgentHarness, AgentSessionInput } from "../port";
import { END_GRACE_MS, endAgentProcesses } from "../session/agent-processes";
import { fakeBin } from "../testing/fixtures/bin";
import type { FakeProcessLine } from "../testing/fixtures/fake-process";
import { acpHarness } from "./acp";
import { claudeCodeHarness } from "./claude-code";
import { codexHarness } from "./codex";
import { grokBuildHarness } from "./grok-build";
import { opencodeHarness } from "./opencode";

const GRACE_MS = 300;

let dir: string;
let cwd: string;
let log: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "nightshift-process-end-"));
	cwd = await mkdtemp(join(tmpdir(), "nightshift-process-end-cwd-"));
	log = join(dir, "processes.jsonl");
});

function alive(target: number): boolean {
	try {
		process.kill(target, 0);
		return true;
	} catch {
		return false;
	}
}

async function lines(): Promise<FakeProcessLine[]> {
	const text = await readFile(log, "utf8").catch(() => "");
	return text
		.split("\n")
		.filter(Boolean)
		.map((line) => JSON.parse(line));
}

function left(started: FakeProcessLine[]): string[] {
	return started.flatMap((one) => [
		...(alive(one.pid) ? [`agent ${one.pid}`] : []),
		...(alive(-one.group) ? [`group of the agent ${one.group}`] : []),
		...(one.child && alive(one.child) ? [`child ${one.child}`] : []),
		...(one.child && alive(-one.child) ? ["group of the child"] : []),
	]);
}

afterEach(async () => {
	for (const one of await lines()) {
		for (const target of [-one.group, one.pid, -(one.child ?? 0), one.child]) {
			try {
				if (target) process.kill(target, "SIGKILL");
			} catch {}
		}
	}
	await rm(dir, { recursive: true, force: true });
	await rm(cwd, { recursive: true, force: true });
});

function input(overrides: Partial<AgentSessionInput> = {}): AgentSessionInput {
	return {
		cwd,
		prompt: "Do the thing",
		model: "fake/model",
		permissionMode: "auto",
		signal: new AbortController().signal,
		...overrides,
	};
}

async function whenStarted(count = 1): Promise<void> {
	const deadline = now() + 10_000;
	while ((await lines()).length < count && now() < deadline) {
		await Bun.sleep(20);
	}
}

type Ended = { last: AgentEvent | undefined; left: string[] };

async function untilEnd(stream: AsyncIterable<AgentEvent>): Promise<Ended> {
	let last: AgentEvent | undefined;
	let leftAtEnd: string[] = [];
	for await (const event of stream) {
		last = event;
		if (event.type === "finished" || event.type === "error") {
			leftAtEnd = left(await lines());
		}
	}
	return { last, left: leftAtEnd };
}

const STUBBORN = {
	FAKE_PROCESS_IGNORES_TERM: "1",
	FAKE_PROCESS_CHILD: "own",
};

type Make = (env: Record<string, string>) => Promise<AgentHarness>;

const HANGING: [string, Make][] = [
	[
		"Claude Code",
		async (env) =>
			claudeCodeHarness({
				claudeExecutable: await fakeBin(dir, "claude", "fake-claude", {
					...env,
					FAKE_PROCESS_HANGS: "1",
				}),
				abortGraceMs: GRACE_MS,
			}),
	],
	[
		"Codex",
		async (env) =>
			codexHarness({
				codexExecutable: await fakeBin(dir, "codex", "fake-codex", {
					...env,
					FAKE_PROCESS_HANGS: "1",
				}),
				abortGraceMs: GRACE_MS,
			}),
	],
	[
		"Grok",
		async (env) =>
			grokBuildHarness({
				grokExecutable: await fakeBin(dir, "grok", "fake-grok", {
					...env,
					FAKE_PROCESS_HANGS: "1",
				}),
				abortGraceMs: GRACE_MS,
			}),
	],
	[
		"an ACP agent",
		async (env) =>
			acpHarness("copilot", {
				executable: await fakeBin(dir, "copilot", "fake-acp", {
					...env,
					FAKE_PROCESS_HANGS: "1",
				}),
				abortGraceMs: GRACE_MS,
			}),
	],
	[
		"OpenCode 1",
		async (env) =>
			opencodeHarness({
				opencodeExecutable: await fakeBin(dir, "opencode", "fake-opencode", {
					...env,
					FAKE_OPENCODE_SLEEP_MS: "600000",
				}),
				abortGraceMs: GRACE_MS,
			}),
	],
];

const HEALTHY: [string, Make][] = [
	[
		"Claude Code",
		async (env) =>
			claudeCodeHarness({
				claudeExecutable: await fakeBin(dir, "claude", "fake-claude", env),
			}),
	],
	[
		"Codex",
		async (env) =>
			codexHarness({
				codexExecutable: await fakeBin(dir, "codex", "fake-codex", env),
			}),
	],
	[
		"Grok",
		async (env) =>
			grokBuildHarness({
				grokExecutable: await fakeBin(dir, "grok", "fake-grok", env),
			}),
	],
	[
		"an ACP agent",
		async (env) =>
			acpHarness("copilot", {
				executable: await fakeBin(dir, "copilot", "fake-acp", env),
			}),
	],
	[
		"OpenCode 1",
		async (env) =>
			opencodeHarness({
				opencodeExecutable: await fakeBin(
					dir,
					"opencode",
					"fake-opencode",
					env,
				),
			}),
	],
];

async function stopsSeen(file: string): Promise<number> {
	await Bun.sleep(300);
	const text = await readFile(file, "utf8").catch(() => "");
	return text.split("\n").filter(Boolean).length;
}

describe("the processes of a session that ends", () => {
	test.each(HEALTHY)(
		"%s: a step that ends well ends before the grace of a stop, also when its process ignores SIGTERM",
		async (_name, make) => {
			const harness = await make({
				FAKE_PROCESS_LOG: log,
				FAKE_PROCESS_IGNORES_TERM: "1",
			});

			const first = await Promise.race([
				untilEnd(harness.run(input())),
				Bun.sleep(END_GRACE_MS).then(() => "the grace of a stop"),
			]);

			expect(first).toMatchObject({ last: { type: "finished" }, left: [] });
		},
		30_000,
	);

	test.each([
		["a stop of the session, then a stop of Night Shift", true],
		["a stop of Night Shift, then a stop of the session", false],
	])(
		"%s: the agent gets SIGTERM once",
		async (_name, sessionFirst) => {
			const stops = join(dir, "stops");
			const harness = claudeCodeHarness({
				claudeExecutable: await fakeBin(dir, "claude", "fake-claude", {
					FAKE_PROCESS_LOG: log,
					FAKE_PROCESS_HANGS: "1",
					FAKE_PROCESS_STOPS: stops,
				}),
			});
			const controller = new AbortController();
			const ended = untilEnd(harness.run(input({ signal: controller.signal })));
			await whenStarted();

			if (sessionFirst) controller.abort();
			const nightShift = endAgentProcesses(5_000);
			await Bun.sleep(20);
			controller.abort();
			await nightShift;

			expect((await ended).left).toEqual([]);
			expect(await stopsSeen(stops)).toBe(1);
		},
		30_000,
	);

	test.each(HANGING)(
		"%s: an agent that ignores the stop is gone, with its child, when the session ends",
		async (_name, make) => {
			const harness = await make({ FAKE_PROCESS_LOG: log, ...STUBBORN });
			const bystander = Bun.spawn(["sh", "-c", "exec sleep 600"], {
				cwd,
				detached: true,
				stdio: ["ignore", "ignore", "ignore"],
			});
			const controller = new AbortController();
			void whenStarted().then(() => controller.abort());

			try {
				const ended = await untilEnd(
					harness.run(input({ signal: controller.signal })),
				);

				expect(await lines()).toHaveLength(1);
				expect(ended.last).toMatchObject({ type: "error", kind: "aborted" });
				expect(ended.left).toEqual([]);
				expect(alive(bystander.pid)).toBe(true);
			} finally {
				bystander.kill("SIGKILL");
			}
		},
		30_000,
	);

	test("an agent that fails and leaves a child: the child is gone when the session ends as failed", async () => {
		const harness = claudeCodeHarness({
			claudeExecutable: await fakeBin(dir, "claude", "fake-claude", {
				FAKE_PROCESS_LOG: log,
				FAKE_PROCESS_CHILD: "group",
				FAKE_CLAUDE_RESULT_ERROR: "API Error: Connection error.",
			}),
			abortGraceMs: GRACE_MS,
		});

		const ended = await untilEnd(harness.run(input()));

		const [started] = await lines();
		expect(started?.child).toBeGreaterThan(1);
		expect(ended.last).toMatchObject({ type: "error", kind: "network" });
		expect(ended.left).toEqual([]);
	}, 30_000);

	test("a session that continues in the same folder starts after the processes of the stopped session are gone", async () => {
		const hanging = claudeCodeHarness({
			claudeExecutable: await fakeBin(dir, "claude", "fake-claude", {
				FAKE_PROCESS_LOG: log,
				FAKE_PROCESS_HANGS: "1",
				...STUBBORN,
			}),
			abortGraceMs: GRACE_MS,
		});
		const next = claudeCodeHarness({
			claudeExecutable: await fakeBin(dir, "claude-next", "fake-claude", {
				FAKE_PROCESS_LOG: log,
			}),
		});
		const controller = new AbortController();
		const first = untilEnd(hanging.run(input({ signal: controller.signal })));
		await whenStarted();

		controller.abort();
		const second = await untilEnd(
			next.run(input({ resumeSessionId: "fake-claude-session" })),
		);
		await first;

		const started = await lines();
		expect(second.last?.type).toBe("finished");
		expect(started).toHaveLength(2);
		expect(started[1]?.beside).toEqual([]);
	}, 30_000);
});
