import { spawn } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";

export type FakeProcessLine = {
	pid: number;
	group: number;
	child?: number;
	beside: number[];
};

function alive(target: number): boolean {
	try {
		process.kill(target, 0);
		return true;
	} catch {
		return false;
	}
}

function before(log: string): number[] {
	if (!existsSync(log)) return [];
	return readFileSync(log, "utf8")
		.split("\n")
		.filter(Boolean)
		.flatMap((line) => {
			const one: FakeProcessLine = JSON.parse(line);
			return [one.pid, ...(one.child ? [one.child] : [])];
		});
}

function ownGroup(): number {
	if (existsSync("/proc/self/stat")) {
		const stat = readFileSync("/proc/self/stat", "utf8");
		return Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[2]);
	}
	return Number(
		Bun.spawnSync(["ps", "-o", "pgid=", "-p", String(process.pid)])
			.stdout.toString()
			.trim(),
	);
}

export async function fakeProcess(): Promise<void> {
	const log = process.env.FAKE_PROCESS_LOG;
	if (!log) return;
	if (process.env.FAKE_PROCESS_IGNORES_TERM) process.on("SIGTERM", () => {});
	const stops = process.env.FAKE_PROCESS_STOPS;
	if (stops) {
		process.on("SIGTERM", () => {
			appendFileSync(stops, "SIGTERM\n");
			setTimeout(() => process.exit(143), 150);
		});
	}
	const beside = before(log).filter(alive);
	const kind = process.env.FAKE_PROCESS_CHILD;
	const child = kind
		? spawn("sh", ["-c", "trap '' TERM; sleep 600"], {
				stdio: "ignore",
				detached: kind === "own",
			})
		: undefined;
	child?.unref();
	const repo = process.env.FAKE_PROCESS_GIT_COMMIT;
	if (repo) {
		spawn("git", ["commit", "-am", "work"], { cwd: repo, stdio: "ignore" });
		while (!existsSync(`${repo}/.git/index.lock`)) await Bun.sleep(10);
	}
	const group = ownGroup();
	const line: FakeProcessLine = {
		pid: process.pid,
		group,
		...(child?.pid ? { child: child.pid } : {}),
		beside,
	};
	appendFileSync(log, `${JSON.stringify(line)}\n`);
	if (!process.env.FAKE_PROCESS_HANGS) return;
	setInterval(() => {}, 60_000);
	await new Promise(() => {});
}
