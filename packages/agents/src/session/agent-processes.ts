import { now } from "@nightshift/time";
import type {
	SandboxHandle,
	SandboxProvider,
	SpawnHandle,
} from "@tanstack/ai-sandbox";
import {
	keepProcessRecordIn,
	processEnded,
	processStarted,
	recordedByAnEarlierStart,
	recordsProcesses,
	sameCommand,
	sameStart,
} from "./process-record";
import {
	type ProcessRow,
	processIdentity,
	processTable,
	processTableNow,
	zombiesStay,
} from "./process-table";

export const END_GRACE_MS = 10_000;
const ORPHAN_GRACE_MS = 5_000;
const KILL_WAIT_MS = 1_000;
const TREE_KNOWN_WITHIN_MS = 300;
const ZOMBIE_WAIT_MS = 50;
const POLL_NOW_MS = 50;
const COMMAND_SETTLES_MS = 3_000;
const POLL_FIRST_MS = 2;
const ZOMBIES_STAY = zombiesStay();
const POLL_MS = ZOMBIES_STAY ? 50 : 20;

type Tree = { pids: Map<number, string>; groups: Set<number> };
type Started = {
	leader: number;
	endsAtAbort: boolean;
	exited: boolean;
	seen: Map<number, string>;
	looking?: Promise<void>;
};

type Kept = {
	nightshiftStartedAgents?: {
		live: Set<Started>;
		ending: Map<string, Set<Promise<void>>>;
	};
};

const kept = globalThis as Kept;
kept.nightshiftStartedAgents ??= { live: new Set(), ending: new Map() };
const registry = kept.nightshiftStartedAgents;

const running = (some: readonly Started[]) =>
	some.filter((one) => !one.exited).map((one) => one.leader);

const mayRun = (some: readonly Started[]) =>
	some.some((one) => !one.exited || one.seen.size > 0 || one.looking);

function seenBy(
	some: readonly Started[],
	before?: Tree,
): (row: ProcessRow) => boolean {
	return (row) =>
		before?.pids.get(row.pid) === row.startedAt ||
		some.some((one) => one.seen.get(row.pid) === row.startedAt);
}

export function treeOf(
	rows: readonly ProcessRow[] | undefined,
	ownLeaders: readonly number[],
	seen: (row: ProcessRow) => boolean,
): Tree {
	const pids = new Map<number, string>();
	const groups = new Set(ownLeaders);
	if (!rows) return { pids, groups };
	const own = rows.find((row) => row.pid === process.pid)?.pgid;
	let grew = true;
	while (grew) {
		grew = false;
		for (const row of rows) {
			if (row.pid <= 1 || row.pid === process.pid) continue;
			if (pids.has(row.pid)) continue;
			if (!seen(row) && !pids.has(row.ppid) && !groups.has(row.pgid)) continue;
			pids.set(row.pid, row.startedAt);
			if (row.pgid > 1 && row.pgid !== own) groups.add(row.pgid);
			grew = true;
		}
	}
	return { pids, groups };
}

async function treeNow(some: readonly Started[], before?: Tree): Promise<Tree> {
	const own = running(some);
	const rows = await processTable();
	return treeOf(rows, rows ? own : running(some), seenBy(some, before));
}

function remember(some: readonly Started[], tree: Tree): void {
	for (const one of some) {
		for (const [pid, startedAt] of tree.pids) one.seen.set(pid, startedAt);
	}
}

function alive(target: number): boolean {
	try {
		process.kill(target, 0);
		return true;
	} catch {
		return false;
	}
}

function answers(tree: Tree): boolean {
	for (const group of tree.groups) if (alive(-group)) return true;
	for (const pid of tree.pids.keys()) if (alive(pid)) return true;
	return false;
}

async function left(tree: Tree): Promise<"processes" | "zombies" | "nothing"> {
	if (!answers(tree)) return "nothing";
	if (!ZOMBIES_STAY) return "processes";
	const rows = await processTable();
	if (!rows) return "processes";
	return inTree(rows, tree) ? "processes" : "zombies";
}

async function collected(tree: Tree): Promise<void> {
	const until = now() + ZOMBIE_WAIT_MS;
	while (answers(tree) && now() < until) await Bun.sleep(POLL_FIRST_MS);
}

function send(tree: Tree, signal: "SIGTERM" | "SIGKILL"): void {
	for (const group of tree.groups) {
		try {
			process.kill(-group, signal);
		} catch {}
	}
}

async function gone(tree: Tree, at: number): Promise<boolean> {
	let wait = POLL_FIRST_MS;
	for (;;) {
		const still = await left(tree);
		if (still === "zombies") await collected(tree);
		if (still !== "processes") return true;
		if (now() >= at) return false;
		await Bun.sleep(wait);
		wait = Math.min(wait * 2, POLL_MS);
	}
}

async function endTree(
	some: readonly Started[],
	first: Tree,
	killAt: number,
): Promise<void> {
	if (await gone(first, killAt)) return;
	const last = await treeNow(some, first);
	send(last, "SIGKILL");
	await gone(last, now() + KILL_WAIT_MS);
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

function recorded(one: Started): () => void {
	if (!recordsProcesses()) return () => {};
	let again: ReturnType<typeof setTimeout> | undefined;
	const read = async () => {
		const identity = await processIdentity(one.leader);
		if (identity && !one.exited) processStarted(one.leader, identity);
	};
	void read().then(() => {
		if (one.exited) return;
		again = setTimeout(() => void read(), COMMAND_SETTLES_MS);
		again.unref();
	});
	return () => clearTimeout(again);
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
	stop(): Promise<void> | undefined;
	end(as: "finished" | "failed"): Promise<void>;
};

export function sessionProcesses(
	cwd: string,
	graceMs: number = END_GRACE_MS,
): SessionProcesses {
	const started: Started[] = [];
	let stopping: Promise<void> | undefined;

	const drop = (one: Started) => {
		registry.live.delete(one);
		const at = started.indexOf(one);
		if (at >= 0) started.splice(at, 1);
	};
	const forget = () => {
		for (const one of started.splice(0)) {
			registry.live.delete(one);
			processEnded(one.leader);
		}
	};
	const look = async (one: Started) => {
		const rows = await processTable();
		const tree = treeOf(rows, [one.leader], () => false);
		remember([one], tree);
		one.looking = undefined;
		if (rows && tree.pids.size === 0 && !stopping) drop(one);
	};
	const seenTree = async (some: readonly Started[]) => {
		await Promise.all(some.map((one) => one.looking));
		const tree = await treeNow(some);
		remember(some, tree);
		return tree;
	};

	return {
		watch: (provider) =>
			watched(provider, (child, endsAtAbort) => {
				const leader = child.pid;
				if (leader <= 1) return;
				if (stopping) {
					send({ pids: new Map(), groups: new Set([leader]) }, "SIGKILL");
					return;
				}
				const one: Started = {
					leader,
					endsAtAbort,
					exited: false,
					seen: new Map(),
				};
				started.push(one);
				registry.live.add(one);
				const settled = recorded(one);
				const ended = () => {
					one.exited = true;
					settled();
					processEnded(leader);
					if (stopping) return;
					if (alive(-leader)) one.looking = look(one);
					else drop(one);
				};
				void child.wait().then(ended, ended);
			}),
		stop() {
			if (stopping) return undefined;
			const some = started.slice();
			if (!mayRun(some)) {
				stopping = Promise.resolve();
				return undefined;
			}
			const killAt = now() + graceMs;
			const atAbort = some.filter((one) => one.endsAtAbort);
			const first = Promise.all(some.map((one) => one.looking)).then(
				async () => {
					const own = running(some);
					const ownAtAbort = running(atAbort);
					const rows = await processTable();
					const tree = treeOf(rows, rows ? own : running(some), seenBy(some));
					remember(some, tree);
					const outside = treeOf(rows, rows ? ownAtAbort : [], () => false);
					for (const leader of ownAtAbort) outside.groups.delete(leader);
					send(outside, "SIGTERM");
					return tree;
				},
			);
			stopping = ending(
				cwd,
				first.then((tree) => endTree(some, tree, killAt)),
			);
			return Promise.race([
				first.then(
					() => {},
					() => {},
				),
				Bun.sleep(TREE_KNOWN_WITHIN_MS),
			]);
		},
		async end(as) {
			const some = started.slice();
			if (!stopping && as === "finished") {
				const live = some.filter((one) => !one.exited);
				if (live.length > 0) {
					const tree = { pids: new Map(), groups: new Set(running(live)) };
					send(tree, "SIGTERM");
					stopping = ending(cwd, endTree(live, tree, now() + graceMs));
				}
			}
			if (!stopping && as === "failed" && mayRun(some)) {
				const killAt = now() + graceMs;
				stopping = ending(
					cwd,
					seenTree(some).then((tree) => {
						send(tree, "SIGTERM");
						return endTree(some, tree, killAt);
					}),
				);
			}
			await stopping;
			forget();
		},
	};
}

export async function agentProcessesEnded(cwd: string): Promise<void> {
	await Promise.all(registry.ending.get(cwd) ?? []);
}

export async function endAgentProcesses(graceMs: number): Promise<void> {
	const killAt = now() + graceMs;
	const some = [...registry.live];
	if (!mayRun(some)) return;
	try {
		await Promise.all(some.map((one) => one.looking));
		const first = await treeNow(some);
		send(first, "SIGTERM");
		await endTree(some, first, killAt);
	} catch (error) {
		console.warn("[agents] the agent processes did not end cleanly:", error);
	}
}

function inTree(rows: readonly ProcessRow[], tree: Tree): boolean {
	return rows.some(
		(row) =>
			tree.groups.has(row.pgid) || tree.pids.get(row.pid) === row.startedAt,
	);
}

export function endAgentProcessesNow(graceMs: number): void {
	const killAt = now() + graceMs;
	const some = [...registry.live];
	registry.live.clear();
	if (!mayRun(some)) return;
	const own = running(some);
	const first = treeOf(processTableNow(), own, seenBy(some));
	send(first, "SIGTERM");
	let rows = processTableNow();
	while (rows ? inTree(rows, first) : answers(first)) {
		if (now() >= killAt) {
			send(treeOf(rows, own, seenBy(some, first)), "SIGKILL");
			return;
		}
		Bun.sleepSync(POLL_NOW_MS);
		rows = processTableNow();
	}
}

export function killAgentProcesses(): void {
	const some = [...registry.live];
	registry.live.clear();
	if (!mayRun(some)) return;
	const own = running(some);
	send(treeOf(processTableNow(), own, seenBy(some)), "SIGKILL");
}

export async function recordAgentProcesses(file: string): Promise<void> {
	const before = recordedByAnEarlierStart(file);
	if (before.length > 0) {
		const rows = await processTable();
		const orphans: Started[] = [];
		for (const entry of before) {
			const row = rows?.find((one) => one.pid === entry.leader);
			if (!row || !sameStart(entry, row)) continue;
			if (!sameCommand(entry, await processIdentity(entry.leader))) continue;
			orphans.push({
				leader: entry.leader,
				endsAtAbort: false,
				exited: true,
				seen: new Map([[entry.leader, entry.startedAt]]),
			});
		}
		if (orphans.length > 0) {
			const first = treeOf(rows, [], seenBy(orphans));
			send(first, "SIGTERM");
			await endTree(orphans, first, now() + ORPHAN_GRACE_MS);
		}
	}
	keepProcessRecordIn(file);
}
