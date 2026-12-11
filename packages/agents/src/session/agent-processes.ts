import { now } from "@nightshift/time";
import type {
	SandboxHandle,
	SandboxProvider,
	SpawnHandle,
} from "@tanstack/ai-sandbox";

export const END_GRACE_MS = 3_000;
const KILL_WAIT_MS = 1_000;
const POLL_FIRST_MS = 2;
const POLL_MS = 20;

type Row = { pid: number; ppid: number; pgid: number };
type Tree = { pids: Set<number>; groups: Set<number> };
type Started = { leader: number; endsAtAbort: boolean };

type Kept = {
	nightshiftAgentProcesses?: {
		live: Set<Started>;
		ending: Map<string, Set<Promise<void>>>;
	};
};

const kept = globalThis as Kept;
kept.nightshiftAgentProcesses ??= { live: new Set(), ending: new Map() };
const registry = kept.nightshiftAgentProcesses;

function processTable(): Row[] {
	try {
		const ps = Bun.spawnSync(["ps", "-A", "-o", "pid=,ppid=,pgid="]);
		if (ps.exitCode !== 0) return [];
		return ps.stdout
			.toString()
			.split("\n")
			.flatMap((line) => {
				const [pid, ppid, pgid] = line.trim().split(/\s+/).map(Number);
				return pid && pgid && ppid !== undefined && !Number.isNaN(ppid)
					? [{ pid, ppid, pgid }]
					: [];
			});
	} catch {
		return [];
	}
}

function treeOf(
	leaders: readonly number[],
	rows: readonly Row[],
	before?: Tree,
): Tree {
	const own = rows.find((row) => row.pid === process.pid)?.pgid;
	const pids = new Set(leaders);
	const groups = new Set([...leaders, ...(before?.groups ?? [])]);
	let grew = true;
	while (grew) {
		grew = false;
		for (const row of rows) {
			if (row.pid <= 1 || row.pid === process.pid) continue;
			const known = before?.pids.has(row.pid) && before.groups.has(row.pgid);
			if (!known && !pids.has(row.ppid) && !groups.has(row.pgid)) continue;
			if (!pids.has(row.pid)) {
				pids.add(row.pid);
				grew = true;
			}
			if (row.pgid > 1 && row.pgid !== own && !groups.has(row.pgid)) {
				groups.add(row.pgid);
				grew = true;
			}
		}
	}
	return { pids, groups };
}

function alive(target: number): boolean {
	try {
		process.kill(target, 0);
		return true;
	} catch {
		return false;
	}
}

function left(tree: Tree): boolean {
	for (const group of tree.groups) if (alive(-group)) return true;
	for (const pid of tree.pids) if (alive(pid)) return true;
	return false;
}

function send(tree: Tree, signal: "SIGTERM" | "SIGKILL"): void {
	for (const group of tree.groups) {
		try {
			process.kill(-group, signal);
		} catch {}
	}
}

async function until(done: () => boolean, at: number): Promise<boolean> {
	let wait = POLL_FIRST_MS;
	while (!done()) {
		if (now() >= at) return false;
		await Bun.sleep(wait);
		wait = Math.min(wait * 2, POLL_MS);
	}
	return true;
}

async function endTree(
	leaders: readonly number[],
	first: Tree,
	killAt: number,
): Promise<void> {
	if (await until(() => !left(first), killAt)) return;
	const last = treeOf(leaders, processTable(), first);
	send(last, "SIGKILL");
	await until(() => !left(last), now() + KILL_WAIT_MS);
}

function ending(cwd: string, work: Promise<void>): Promise<void> {
	const inFolder = registry.ending.get(cwd) ?? new Set();
	registry.ending.set(cwd, inFolder);
	inFolder.add(work);
	const done = () => {
		inFolder.delete(work);
		if (inFolder.size === 0 && registry.ending.get(cwd) === inFolder) {
			registry.ending.delete(cwd);
		}
	};
	void work.then(done, done);
	return work;
}

function watched(
	provider: SandboxProvider,
	onStart: (child: SpawnHandle, endsAtAbort: boolean) => void,
): SandboxProvider {
	const wrap = (handle: SandboxHandle): SandboxHandle => {
		const process: SandboxHandle["process"] = {
			exec: (command, options) => handle.process.exec(command, options),
			spawn: async (command, options) => {
				const child = await handle.process.spawn(command, options);
				onStart(child, options?.signal !== undefined);
				return child;
			},
		};
		return new Proxy(handle, {
			get(target, prop) {
				if (prop === "process") return process;
				const value = Reflect.get(target, prop, target);
				return typeof value === "function" ? value.bind(target) : value;
			},
		});
	};
	return {
		name: provider.name,
		capabilities: () => provider.capabilities(),
		create: async (input) => wrap(await provider.create(input)),
		resume: async (input) => {
			const handle = await provider.resume(input);
			return handle ? wrap(handle) : null;
		},
		destroy: (input) => provider.destroy(input),
	};
}

export type SessionProcesses = {
	watch(provider: SandboxProvider): SandboxProvider;
	stop(): void;
	end(as: "finished" | "failed"): Promise<void>;
};

export function sessionProcesses(
	cwd: string,
	graceMs: number = END_GRACE_MS,
): SessionProcesses {
	const started: Started[] = [];
	let stopping: Promise<void> | undefined;

	const leadersOf = (some: readonly Started[]) => some.map((one) => one.leader);
	const forget = () => {
		for (const one of started.splice(0)) registry.live.delete(one);
	};

	return {
		watch: (provider) =>
			watched(provider, (child, endsAtAbort) => {
				const leader = child.pid;
				if (leader <= 1) return;
				if (stopping) {
					send({ pids: new Set(), groups: new Set([leader]) }, "SIGKILL");
					return;
				}
				const one = { leader, endsAtAbort };
				started.push(one);
				registry.live.add(one);
				const ended = () => {
					if (alive(-leader)) return;
					registry.live.delete(one);
					const at = started.indexOf(one);
					if (at >= 0) started.splice(at, 1);
				};
				void child.wait().then(ended, ended);
			}),
		stop() {
			if (stopping) return;
			const targets = started.filter((one) => alive(-one.leader));
			if (targets.length === 0) {
				stopping = Promise.resolve();
				return;
			}
			const rows = processTable();
			const atAbort = leadersOf(targets.filter((one) => one.endsAtAbort));
			const outside = treeOf(atAbort, rows);
			for (const leader of atAbort) outside.groups.delete(leader);
			send(outside, "SIGTERM");
			const leaders = leadersOf(targets);
			stopping = ending(
				cwd,
				endTree(leaders, treeOf(leaders, rows), now() + graceMs),
			);
		},
		async end(as) {
			if (stopping) {
				await stopping;
				forget();
				return;
			}
			const targets = started.filter((one) =>
				alive(as === "finished" ? one.leader : -one.leader),
			);
			if (targets.length > 0) {
				const leaders = leadersOf(targets);
				const tree = treeOf(leaders, as === "finished" ? [] : processTable());
				send(tree, "SIGTERM");
				stopping = ending(cwd, endTree(leaders, tree, now() + graceMs));
				await stopping;
			}
			forget();
		},
	};
}

export async function agentProcessesEnded(cwd: string): Promise<void> {
	await Promise.all(registry.ending.get(cwd) ?? []);
}

export function killAgentProcesses(): void {
	const leaders = [...registry.live]
		.map((one) => one.leader)
		.filter((leader) => alive(-leader));
	registry.live.clear();
	if (leaders.length === 0) return;
	send(treeOf(leaders, processTable()), "SIGKILL");
}
