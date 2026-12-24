import { Database } from "bun:sqlite";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { seedFlows } from "@nightshift/engine/testing";
import { FLOW_VERSION, type Schedule } from "@nightshift/flows";
import {
	type Daemon,
	pair,
	savesOn,
	startDaemon,
	stopDaemon,
	waitFor,
} from "../test-daemons";

const root = mkdtempSync(join(tmpdir(), "nightshift-signal-webhook-"));
const REMOTE = "https://example.com/acme/signals.git";
const SECRET = "a-secret-of-the-sender";
const TAKES_WEBHOOKS = { NIGHTSHIFT_SCHEDULER: "on", HOOK_SECRET: SECRET };

const watchFlow = {
	version: FLOW_VERSION,
	inputs: [{ name: "pr", type: "text" }],
	outputs: [],
	start: "watch",
	nodes: [
		{
			id: "watch",
			type: "wait",
			position: { x: 0, y: 0 },
			until: {
				kind: "any",
				signal: { name: "pr-changed", key: "{{pr}}" },
				command: { command: "exit 1", everyMinutes: 10 },
			},
		},
	],
	edges: [],
};

const prChanged: Schedule = {
	id: "pr-changed",
	inputs: {},
	enabled: true,
	// biome-ignore lint/suspicious/noTemplateCurlyInString: a secret reference, as a person writes it.
	webhook: { secret: "${HOOK_SECRET}" },
	signal: {
		name: "pr-changed",
		key: "$exists(event.body.pull_request) ? event.body.pull_request.number : event.body.check_suite.pull_requests[0].number",
	},
};

let host: Daemon;
let device: Daemon;
let alone: Daemon;
let deviceId: string;
let hosted: string;
let own: string;

async function repo(name: string): Promise<string> {
	const path = join(root, name);
	mkdirSync(path, { recursive: true });
	const git = async (...args: string[]) => {
		const child = Bun.spawn(
			[
				"git",
				"-c",
				"user.name=Night Shift Test",
				"-c",
				"user.email=test@nightshift.invalid",
				"-c",
				"commit.gpgsign=false",
				...args,
			],
			{ cwd: path, stdout: "ignore", stderr: "pipe" },
		);
		if ((await child.exited) !== 0) {
			throw new Error(await new Response(child.stderr).text());
		}
	};
	await Bun.write(join(path, "README.md"), `# ${name}\n`);
	await git("init", "-q", "-b", "main");
	await git("remote", "add", "origin", REMOTE);
	await git("add", "README.md");
	await git("commit", "-q", "-m", "initial");
	return path;
}

function deliver(
	to: Daemon,
	projectId: string,
	githubEvent: string,
	payload: unknown,
): Promise<Response> {
	const body = JSON.stringify(payload);
	return fetch(`${to.url}/hooks/${projectId}/pr-changed`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"x-github-event": githubEvent,
			"x-hub-signature-256": `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`,
		},
		body,
	});
}

async function sleepsOn(daemon: Daemon, projectId: string, pr: string) {
	const started = await daemon.client.runs.start({
		projectId,
		flowName: "watch",
		inputs: { pr },
	});
	await waitFor(
		() => daemon.client.runs.get({ runId: started.id }),
		(run) => run.status === "sleeping",
		60_000,
	);
	return started;
}

function recorded(daemon: Daemon) {
	const db = new Database(join(daemon.dataDir, "nightshift.db"), {
		readonly: true,
	});
	try {
		const rows = db
			.query(
				"select payload from event where type = 'WebhookReceived' order by seq",
			)
			.all() as { payload: string }[];
		return rows.map((row) => {
			const { woke, signal } = JSON.parse(row.payload);
			return { woke, signal };
		});
	} finally {
		db.close();
	}
}

async function records(daemon: Daemon, count: number) {
	return waitFor(
		() => recorded(daemon),
		(list) => list.length >= count,
	);
}

async function wakes(daemon: Daemon, runId: string) {
	const run = await waitFor(
		() => daemon.client.runs.get({ runId }),
		(current) => current.status === "finished",
		30_000,
	);
	return run.steps.map((step) => step.outcome);
}

beforeAll(async () => {
	[host, device, alone] = await Promise.all([
		startDaemon(root, "host", { NIGHTSHIFT_HOST: "on", ...TAKES_WEBHOOKS }),
		startDaemon(root, "device", TAKES_WEBHOOKS),
		startDaemon(root, "alone", TAKES_WEBHOOKS),
	]);
	deviceId = await pair(host, device);
	await waitFor(
		async () => (await device.client.devices.list()).thisComputer?.hosts ?? [],
		(hosts) => hosts[0]?.status === "online",
	);
	hosted = (await host.client.projects.add({ repoPath: await repo("on-host") }))
		.id;
	const spaceId = (await host.client.spaces.list()).active as string;
	await waitFor(
		async () => (await device.client.spaces.list()).spaces,
		(spaces) => spaces.some((s) => s.id === spaceId),
	);
	await device.client.spaces.switch({ spaceId });
	const folder = await repo("on-device");
	await waitFor(
		() => device.client.projects.add({ repoPath: folder }).catch(() => null),
		(project) => project !== null,
	);
	await seedFlows(savesOn(host), hosted, { watch: watchFlow }, [prChanged]);
	await waitFor(
		async () =>
			(await device.client.flows.list({ projectId: hosted })).map(
				(f) => f.name,
			),
		(names) => names.includes("watch"),
	);
	own = (await alone.client.projects.add({ repoPath: await repo("on-alone") }))
		.id;
	await seedFlows(savesOn(alone), own, { watch: watchFlow }, [prChanged]);
}, 180_000);

afterAll(async () => {
	await Promise.all([stopDaemon(host), stopDaemon(device), stopDaemon(alone)]);
	rmSync(root, { recursive: true, force: true });
});

describe("a webhook that GitHub sends for a pull request", () => {
	test("wakes the run that waits for that pull request on a computer without a Host, and says so", async () => {
		const seven = await sleepsOn(alone, own, "7");
		const eight = await sleepsOn(alone, own, "8");

		const answer = await deliver(alone, own, "pull_request", {
			action: "synchronize",
			pull_request: { number: 7 },
		});
		expect(answer.status).toBe(202);
		expect(await wakes(alone, seven.id)).toEqual(["done"]);
		expect((await alone.client.runs.get({ runId: eight.id })).status).toBe(
			"sleeping",
		);
		expect(await records(alone, 1)).toEqual([
			{
				woke: 1,
				signal: {
					name: "pr-changed",
					key: "7",
					otherKey: 1,
					noRule: 0,
					elsewhere: 0,
					gone: 0,
					failed: 0,
				},
			},
		]);
	}, 120_000);

	test("a check suite wakes the run of its pull request, and a pull request that no run waits for wakes none", async () => {
		const nine = await sleepsOn(alone, own, "9");
		const before = recorded(alone).length;

		const other = await deliver(alone, own, "pull_request", {
			action: "opened",
			pull_request: { number: 41 },
		});
		expect(other.status).toBe(202);
		expect((await records(alone, before + 1)).at(-1)).toEqual({
			woke: 0,
			signal: {
				name: "pr-changed",
				key: "41",
				otherKey: 2,
				noRule: 0,
				elsewhere: 0,
				gone: 0,
				failed: 0,
			},
		});

		const suite = await deliver(alone, own, "check_suite", {
			action: "completed",
			check_suite: { conclusion: "success", pull_requests: [{ number: 9 }] },
		});
		expect(suite.status).toBe(202);
		expect(await wakes(alone, nine.id)).toEqual(["done"]);
		expect((await records(alone, before + 2)).at(-1)).toMatchObject({
			woke: 1,
			signal: { key: "9" },
		});
	}, 120_000);

	test("wakes a run that the Host walks, whoever started it, and the Device sends the sender to the Host", async () => {
		const fromHost = await sleepsOn(host, hosted, "7");
		const fromDevice = await device.client.runs.start({
			projectId: hosted,
			flowName: "watch",
			inputs: { pr: "7" },
			deviceId,
		});
		await waitFor(
			() => host.client.runs.get({ runId: fromDevice.id }),
			(run) => run.status === "sleeping",
			60_000,
		);

		const refused = await deliver(device, hosted, "pull_request", {
			action: "synchronize",
			pull_request: { number: 7 },
		});
		expect(refused.status).toBe(409);
		expect(recorded(device)).toEqual([]);

		const answer = await deliver(host, hosted, "pull_request", {
			action: "synchronize",
			pull_request: { number: 7 },
		});
		expect(answer.status).toBe(202);
		expect(await wakes(host, fromHost.id)).toEqual(["done"]);
		expect(await wakes(host, fromDevice.id)).toEqual(["done"]);
		expect(await records(host, 1)).toEqual([
			{
				woke: 2,
				signal: {
					name: "pr-changed",
					key: "7",
					otherKey: 0,
					noRule: 0,
					elsewhere: 0,
					gone: 0,
					failed: 0,
				},
			},
		]);
	}, 120_000);
});
