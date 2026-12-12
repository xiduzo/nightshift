import { existsSync, readdirSync, readFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

export type ProcessRow = {
	pid: number;
	ppid: number;
	pgid: number;
	startedAt: string;
};

export type ProcessIdentity = { startedAt: string; command: string };

const PROC = "/proc";
const READ_WITHIN_MS = 2_000;
const READ_NOW_WITHIN_MS = 1_000;
const PS = existsSync("/bin/ps") ? "/bin/ps" : "ps";
const PS_ROW = ["-o", "pid=", "-o", "ppid=", "-o", "pgid=", "-o", "stat="];
const PS_TABLE = ["-A", ...PS_ROW, "-o", "lstart="];
const PS_ONE = ["-ww", ...PS_ROW, "-o", "lstart=", "-o", "args=", "-p"];
const CLOCK = /^\d\d:\d\d:\d\d$/;
const YEAR = /^\d{4}$/;
const NUMBER = /^\d+$/;

function whole(text: string | undefined): number | undefined {
	return text !== undefined && NUMBER.test(text) ? Number(text) : undefined;
}

export function procRow(stat: string, boot: string): ProcessRow | undefined {
	const open = stat.indexOf("(");
	const close = stat.lastIndexOf(")");
	if (open < 1 || close < open) return undefined;
	const rest = stat
		.slice(close + 1)
		.trim()
		.split(/\s+/);
	const state = rest[0];
	const pid = whole(stat.slice(0, open).trim());
	const ppid = whole(rest[1]);
	const pgid = whole(rest[2]);
	const ticks = whole(rest[19]);
	if (!state || state === "Z" || state === "X" || state === "x") {
		return undefined;
	}
	if (!pid || ppid === undefined || pgid === undefined || ticks === undefined) {
		return undefined;
	}
	return { pid, ppid, pgid, startedAt: `${boot} ${ticks}` };
}

type PsRow = ProcessRow & { command: string };

export function psRows(output: string): PsRow[] {
	return output.split("\n").flatMap((line) => {
		const words = line.trim().split(/\s+/);
		const [pid, ppid, pgid] = words.slice(0, 3).map(whole);
		const state = words[3];
		const start = words.slice(4, 9);
		if (!pid || ppid === undefined || pgid === undefined) return [];
		if (!state || state.startsWith("Z")) return [];
		if (!CLOCK.test(start[3] ?? "") || !YEAR.test(start[4] ?? "")) return [];
		return [
			{
				pid,
				ppid,
				pgid,
				startedAt: start.join(" "),
				command: words.slice(9).join(" "),
			},
		];
	});
}

function withProc(root: string): boolean {
	return existsSync(join(root, "self", "stat"));
}

export function zombiesStay(root: string = PROC): boolean {
	return withProc(root);
}

function bootFile(root: string): string {
	return join(root, "sys", "kernel", "random", "boot_id");
}

function listed(names: readonly string[]): string[] {
	return names.filter((name) => NUMBER.test(name));
}

async function procTable(root: string): Promise<ProcessRow[]> {
	const boot = (await readFile(bootFile(root), "utf8")).trim();
	const rows = await Promise.all(
		listed(await readdir(root)).map(async (name) => {
			try {
				return procRow(await readFile(join(root, name, "stat"), "utf8"), boot);
			} catch {
				return undefined;
			}
		}),
	);
	return rows.filter((row) => row !== undefined);
}

function procTableNow(root: string): ProcessRow[] {
	const boot = readFileSync(bootFile(root), "utf8").trim();
	return listed(readdirSync(root)).flatMap((name) => {
		try {
			const row = procRow(readFileSync(join(root, name, "stat"), "utf8"), boot);
			return row ? [row] : [];
		} catch {
			return [];
		}
	});
}

function psEnv(): Record<string, string | undefined> {
	return { ...process.env, LC_ALL: "C", TZ: "UTC" };
}

async function ps(args: readonly string[]): Promise<PsRow[] | undefined> {
	const run = Bun.spawn([PS, ...args], {
		stdin: "ignore",
		stdout: "pipe",
		stderr: "ignore",
		env: psEnv(),
		timeout: READ_WITHIN_MS,
		killSignal: "SIGKILL",
	});
	const [output, code] = await Promise.all([
		new Response(run.stdout).text(),
		run.exited,
	]);
	return code === 0 ? psRows(output) : undefined;
}

function within<T>(work: Promise<T>): Promise<T | undefined> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<undefined>((resolve) => {
		timer = setTimeout(() => resolve(undefined), READ_WITHIN_MS);
	});
	return Promise.race([work.catch(() => undefined), late]).finally(() =>
		clearTimeout(timer),
	);
}

export function processTable(
	root: string = PROC,
): Promise<ProcessRow[] | undefined> {
	return within(withProc(root) ? procTable(root) : ps(PS_TABLE));
}

export function processTableNow(root: string = PROC): ProcessRow[] | undefined {
	try {
		if (withProc(root)) return procTableNow(root);
		const run = Bun.spawnSync([PS, ...PS_TABLE], {
			stdin: "ignore",
			stdout: "pipe",
			stderr: "ignore",
			env: psEnv(),
			timeout: READ_NOW_WITHIN_MS,
			killSignal: "SIGKILL",
		});
		return run.exitCode === 0 ? psRows(run.stdout.toString()) : undefined;
	} catch {
		return undefined;
	}
}

async function procIdentity(
	pid: number,
	root: string,
): Promise<ProcessIdentity | undefined> {
	const boot = (await readFile(bootFile(root), "utf8")).trim();
	const folder = join(root, String(pid));
	const row = procRow(await readFile(join(folder, "stat"), "utf8"), boot);
	if (row?.pid !== pid) return undefined;
	const command = (await readFile(join(folder, "cmdline"), "utf8"))
		.split("\0")
		.join(" ")
		.trim();
	return { startedAt: row.startedAt, command };
}

async function psIdentity(pid: number): Promise<ProcessIdentity | undefined> {
	const row = (await ps([...PS_ONE, String(pid)]))?.find(
		(one) => one.pid === pid,
	);
	return row && { startedAt: row.startedAt, command: row.command };
}

export function processIdentity(
	pid: number,
	root: string = PROC,
): Promise<ProcessIdentity | undefined> {
	return within(withProc(root) ? procIdentity(pid, root) : psIdentity(pid));
}
