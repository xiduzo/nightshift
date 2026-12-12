import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FakeProcessLine } from "../testing/fixtures/fake-process";
import { processIdentity } from "./process-table";

const fixture = join(
	import.meta.dir,
	"..",
	"testing",
	"fixtures",
	"night-shift-start.ts",
);

type Saved = {
	owner: string;
	processes: { leader: number; startedAt: string; commands: string[] }[];
};

let dir: string;
let file: string;
let started: Bun.Subprocess[] = [];
let targets = new Set<number>();

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "nightshift-process-record-"));
	file = join(dir, "agent-processes.json");
});

afterEach(async () => {
	for (const proc of started) {
		if (proc.exitCode === null && proc.signalCode === null) {
			proc.kill("SIGKILL");
		}
	}
	started = [];
	for (const pid of targets) {
		for (const target of [-pid, pid]) {
			try {
				process.kill(target, "SIGKILL");
			} catch {}
		}
	}
	targets = new Set();
	await rm(dir, { recursive: true, force: true });
});

function alive(target: number): boolean {
	try {
		process.kill(target, 0);
		return true;
	} catch {
		return false;
	}
}

async function gone(pid: number): Promise<boolean> {
	for (let i = 0; i < 100 && alive(pid); i++) await Bun.sleep(20);
	return !alive(pid);
}

async function nightShift(session?: "hangs" | "ends") {
	const proc = Bun.spawn(["bun", fixture], {
		env: { ...process.env, DIR: dir, ...(session ? { SESSION: session } : {}) },
		stdout: "pipe",
		stderr: "inherit",
	});
	started.push(proc);
	const reader = proc.stdout.getReader();
	let out = "";
	while (!out.includes("ready")) {
		const { value, done } = await reader.read();
		if (done) throw new Error(`Night Shift ended before it was ready: ${out}`);
		out += new TextDecoder().decode(value);
	}
	reader.releaseLock();
	return proc;
}

const saved = async (): Promise<Saved> =>
	JSON.parse(await readFile(file, "utf8"));

async function savedLeaders(count: number): Promise<number[]> {
	for (let i = 0; i < 100; i++) {
		const { processes } = await saved();
		if (processes.length >= count) break;
		await Bun.sleep(20);
	}
	return (await saved()).processes.map((one) => one.leader);
}

async function entry(pid: number) {
	const identity = await processIdentity(pid);
	if (!identity) throw new Error(`process ${pid} has no start`);
	return {
		leader: pid,
		startedAt: identity.startedAt,
		commands: [identity.command],
	};
}

function sleeper(): number {
	const proc = Bun.spawn(["sleep", "600"], {
		stdio: ["ignore", "ignore", "ignore"],
		detached: true,
	});
	started.push(proc);
	targets.add(proc.pid);
	return proc.pid;
}

describe("the agent processes of a Night Shift that died", () => {
	test("an agent that works when Night Shift is killed is gone, with its child, after the next start", async () => {
		const first = await nightShift("hangs");
		const [line] = (await readFile(join(dir, "processes.jsonl"), "utf8")).split(
			"\n",
		);
		const agent: FakeProcessLine = JSON.parse(line ?? "{}");
		const child = agent.child ?? 0;
		targets.add(agent.pid).add(agent.group).add(child);
		expect(await savedLeaders(1)).toEqual([agent.group]);

		first.kill("SIGKILL");
		await first.exited;
		await Bun.sleep(300);
		expect([alive(agent.pid), alive(child)]).toEqual([true, true]);

		expect(await (await nightShift()).exited).toBe(0);

		expect([await gone(agent.pid), await gone(child)]).toEqual([true, true]);
		expect(alive(-agent.group)).toBe(false);
		expect((await saved()).processes).toEqual([]);
	}, 30_000);

	test("only a process with the recorded start and command that leads its own group is ended: a process id that another process has now is not touched", async () => {
		const recorded = sleeper();
		const laterOwner = sleeper();
		const otherCommand = sleeper();
		const noLeader = Bun.spawn(
			[
				"bun",
				"-e",
				"console.log(Bun.spawn(['sleep','600'],{detached:true,stdio:['ignore','ignore','ignore']}).pid);setInterval(()=>{},1000)",
			],
			{ stdout: "pipe" },
		);
		started.push(noLeader);
		const reader = noLeader.stdout.getReader();
		const itsChild = Number(
			new TextDecoder().decode((await reader.read()).value),
		);
		reader.releaseLock();
		targets.add(itsChild);
		await writeFile(
			file,
			JSON.stringify({
				owner: "a Night Shift that died",
				processes: [
					await entry(recorded),
					{
						...(await entry(laterOwner)),
						startedAt: "Sat Dec  5 08:01:09 2026",
					},
					{ ...(await entry(otherCommand)), commands: ["sleep 599", ""] },
					await entry(noLeader.pid),
				],
			}),
		);

		expect(await (await nightShift()).exited).toBe(0);

		expect(await gone(recorded)).toBe(true);
		await Bun.sleep(200);
		expect([
			alive(laterOwner),
			alive(otherCommand),
			alive(noLeader.pid),
			alive(itsChild),
		]).toEqual([true, true, true, true]);
		expect((await saved()).processes).toEqual([]);
	}, 30_000);

	test("a Night Shift whose record another Night Shift took does not write it again", async () => {
		await nightShift("hangs");
		const [line] = (await readFile(join(dir, "processes.jsonl"), "utf8")).split(
			"\n",
		);
		const agent: FakeProcessLine = JSON.parse(line ?? "{}");
		targets
			.add(agent.pid)
			.add(agent.group)
			.add(agent.child ?? 0);
		expect(await savedLeaders(1)).toEqual([agent.group]);
		const taken = JSON.stringify({
			owner: "the next Night Shift",
			processes: [],
		});
		await writeFile(file, taken);

		process.kill(-agent.group, "SIGKILL");
		expect(await gone(agent.pid)).toBe(true);
		await Bun.sleep(300);

		expect(await readFile(file, "utf8")).toBe(taken);
	}, 30_000);

	test("a record that cannot be read is dropped without an error", async () => {
		const stays = sleeper();
		for (const content of [
			"{ not json",
			"[]",
			JSON.stringify({ owner: "x", processes: "none" }),
			JSON.stringify({
				owner: "x",
				processes: [
					null,
					{ ...(await entry(stays)), leader: String(stays) },
					{ leader: stays },
					{ leader: stays, startedAt: (await entry(stays)).startedAt },
					{ ...(await entry(stays)), startedAt: 1 },
					{ ...(await entry(stays)), leader: -stays },
				],
			}),
		]) {
			await writeFile(file, content);
			expect(await (await nightShift()).exited).toBe(0);
			expect((await saved()).processes).toEqual([]);
		}
		expect(alive(stays)).toBe(true);
	}, 30_000);

	test("a session that ends takes its process off the record", async () => {
		expect(await (await nightShift("ends")).exited).toBe(0);
		expect((await saved()).processes).toEqual([]);
		const [line] = (await readFile(join(dir, "processes.jsonl"), "utf8")).split(
			"\n",
		);
		expect(JSON.parse(line ?? "{}").pid).toBeGreaterThan(1);
	}, 30_000);
});
