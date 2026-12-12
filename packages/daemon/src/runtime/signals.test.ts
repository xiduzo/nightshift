import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hot } from "./hot";
import { afterStops } from "./signals";

const fixture = join(import.meta.dir, "fixtures", "signal-stop.ts");
const agentFixture = join(import.meta.dir, "fixtures", "agent-stop.ts");

const SERVE = `#!/bin/sh
(sleep 30) & echo $! > "$DIR/runner"
echo $$ > "$DIR/serve"
wait
`;

let dir = "";
let procs: Bun.Subprocess[] = [];
let grandchildren = new Set<number>();
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "nightshift-signals-"));
	await writeFile(join(dir, "ollama"), SERVE);
	await chmod(join(dir, "ollama"), 0o755);
});
afterEach(async () => {
	hot.nightshiftStopping = undefined;
	for (const proc of procs) {
		if (proc.exitCode === null && proc.signalCode === null)
			proc.kill("SIGKILL");
	}
	procs = [];
	for (const pid of grandchildren) {
		for (const target of [-pid, pid]) {
			if (alive(target)) process.kill(target, "SIGKILL");
		}
	}
	grandchildren = new Set();
	await rm(dir, { recursive: true, force: true });
});

const alive = (pid: number) => {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
};

async function gone(pid: number): Promise<boolean> {
	for (let i = 0; i < 50 && alive(pid); i++) await Bun.sleep(20);
	if (alive(pid)) return false;
	grandchildren.delete(pid);
	return true;
}

async function readPid(name: string): Promise<number> {
	for (let i = 0; i < 200; i++) {
		const pid = Number(
			(
				await Bun.file(join(dir, name))
					.text()
					.catch(() => "")
			).trim(),
		);
		if (pid > 0) return pid;
		await Bun.sleep(20);
	}
	throw new Error(`no ${name} pid`);
}

async function daemon(env: Record<string, string>, script = fixture) {
	const proc = Bun.spawn(["bun", script], {
		env: { ...process.env, DIR: dir, OLLAMA: join(dir, "ollama"), ...env },
		stdout: "pipe",
		stderr: "inherit",
	});
	procs.push(proc);
	const reader = proc.stdout.getReader();
	let out = "";
	while (!out.includes("ready")) {
		const { value, done } = await reader.read();
		if (done) throw new Error(`the fixture ended: ${out}`);
		out += new TextDecoder().decode(value);
	}
	reader.releaseLock();
	return proc;
}

async function started(): Promise<number[]> {
	const serve = await readPid("serve");
	const runner = await readPid("runner");
	grandchildren.add(serve).add(runner);
	return [serve, runner];
}

async function exitWithin(
	proc: ReturnType<typeof Bun.spawn>,
	ms: number,
): Promise<number | null> {
	return Promise.race([proc.exited, Bun.sleep(ms).then(() => null)]);
}

test("a first signal stops the started Ollama and exits with 0", async () => {
	const proc = await daemon({});
	const children = await started();
	proc.kill("SIGINT");
	expect(await exitWithin(proc, 3_000)).toBe(0);
	for (const pid of children) expect(await gone(pid)).toBe(true);
}, 15_000);

test("a second signal during a stop that hangs ends the started Ollama and exits at once", async () => {
	const proc = await daemon({ HANG: "1" });
	const children = await started();
	proc.kill("SIGINT");
	await Bun.sleep(200);
	expect(alive(proc.pid)).toBe(true);
	proc.kill("SIGINT");
	expect(await exitWithin(proc, 1_000)).toBe(130);
	for (const pid of children) expect(await gone(pid)).toBe(true);
}, 15_000);

test("a stop that gives up at its bound still ends the started Ollama", async () => {
	const proc = await daemon({ HANG: "1" });
	const children = await started();
	proc.kill("SIGTERM");
	expect(await exitWithin(proc, 4_000)).toBe(0);
	for (const pid of children) expect(await gone(pid)).toBe(true);
}, 15_000);

async function agentProcesses(): Promise<number[]> {
	const [line] = (await Bun.file(join(dir, "processes.jsonl")).text()).split(
		"\n",
	);
	const started: { pid: number; child?: number } = JSON.parse(line ?? "{}");
	grandchildren.add(started.pid);
	if (started.child) grandchildren.add(started.child);
	return [started.pid, started.child ?? 0];
}

test("a stop ends the agent of a session that still runs, with its child", async () => {
	const proc = await daemon({}, agentFixture);
	const [agent, child] = await agentProcesses();
	expect(alive(agent ?? 0) && alive(child ?? 0)).toBe(true);
	proc.kill("SIGTERM");
	expect(await exitWithin(proc, 8_000)).toBe(0);
	for (const pid of [agent, child]) expect(await gone(pid ?? 0)).toBe(true);
}, 20_000);

const GIT_IDENTITY = {
	GIT_AUTHOR_NAME: "Night Shift",
	GIT_AUTHOR_EMAIL: "test@example.com",
	GIT_COMMITTER_NAME: "Night Shift",
	GIT_COMMITTER_EMAIL: "test@example.com",
	GIT_CONFIG_COUNT: "1",
	GIT_CONFIG_KEY_0: "commit.gpgsign",
	GIT_CONFIG_VALUE_0: "false",
};

async function git(repo: string, ...args: string[]): Promise<number> {
	return Bun.spawn(["git", ...args], {
		cwd: repo,
		stdout: "ignore",
		stderr: "ignore",
		env: { ...process.env, ...GIT_IDENTITY },
	}).exited;
}

async function repoInACommit(): Promise<{
	repo: string;
	lock: string;
	env: Record<string, string>;
}> {
	const repo = join(dir, "repo");
	await mkdir(repo);
	await git(repo, "init", "-q");
	await writeFile(join(repo, "work.txt"), "one\n");
	await git(repo, "add", "work.txt");
	await git(repo, "commit", "-qm", "start");
	await writeFile(join(repo, "work.txt"), "two\n");
	await writeFile(
		join(repo, ".git", "hooks", "pre-commit"),
		"#!/bin/sh\nsleep 30\n",
	);
	await chmod(join(repo, ".git", "hooks", "pre-commit"), 0o755);
	return {
		repo,
		lock: join(repo, ".git", "index.lock"),
		env: { REPO: repo, ...GIT_IDENTITY },
	};
}

test("a stop while the agent is in a git commit: the agent is gone and git removed its lock", async () => {
	const { repo, lock, env } = await repoInACommit();
	const proc = await daemon(env, agentFixture);
	const [agent] = await agentProcesses();
	expect(await Bun.file(lock).exists()).toBe(true);

	proc.kill("SIGTERM");

	expect(await exitWithin(proc, 4_000)).toBe(0);
	expect(await gone(agent ?? 0)).toBe(true);
	expect(await Bun.file(lock).exists()).toBe(false);
	expect(await git(repo, "add", "work.txt")).toBe(0);
}, 20_000);

test("the exit after a lost lease ends the agent first, git removed its lock, and Night Shift did nothing else", async () => {
	const { repo, lock, env } = await repoInACommit();
	const proc = await daemon({ ...env, LEAVE: "lost-lease" }, agentFixture);
	const [agent] = await agentProcesses();

	expect(await exitWithin(proc, 4_000)).toBe(3);
	expect(await gone(agent ?? 0)).toBe(true);
	expect(await Bun.file(lock).exists()).toBe(false);
	expect(await git(repo, "add", "work.txt")).toBe(0);
	expect(await Bun.file(join(dir, "went-on")).exists()).toBe(false);
}, 20_000);

test("the exit after an uncaught exception ends an agent that ignores the stop, with its child, within its bound", async () => {
	const proc = await daemon({ LEAVE: "exception" }, agentFixture);
	const [agent, child] = await agentProcesses();

	expect(await exitWithin(proc, 4_500)).toBe(1);
	for (const pid of [agent, child]) expect(await gone(pid ?? 0)).toBe(true);
}, 20_000);

test("any other exit of Night Shift ends the agent of a session, with its child", async () => {
	const proc = await daemon({ LEAVE: "exit" }, agentFixture);
	const [agent, child] = await agentProcesses();

	expect(await exitWithin(proc, 2_000)).toBe(7);
	for (const pid of [agent, child]) expect(await gone(pid ?? 0)).toBe(true);
}, 20_000);

test("a stop leaves no timer: a process that has only stopped ends at once", async () => {
	const proc = Bun.spawn(
		["bun", join(import.meta.dir, "fixtures", "stop-then-idle.ts")],
		{ stdout: "pipe", stderr: "inherit" },
	);
	procs.push(proc);

	expect(await exitWithin(proc, 3_000)).toBe(0);
	expect(await new Response(proc.stdout).text()).toContain("stopped");
}, 15_000);

test("a second signal during a stop that hangs ends the agent of a session and exits at once", async () => {
	const proc = await daemon({ HANG: "1" }, agentFixture);
	const [agent, child] = await agentProcesses();
	proc.kill("SIGINT");
	await Bun.sleep(200);
	expect(alive(proc.pid)).toBe(true);
	proc.kill("SIGINT");
	expect(await exitWithin(proc, 1_000)).toBe(130);
	for (const pid of [agent, child]) expect(await gone(pid ?? 0)).toBe(true);
}, 15_000);

const ANSWERING_OLLAMA = `const server = Bun.serve({ port: 0, fetch: () => Response.json({ version: "0.13.0" }) });
console.log(server.url.origin);`;

test("an Ollama found running, which Night Shift did not start, survives both signals", async () => {
	const other = Bun.spawn(["bun", "-e", ANSWERING_OLLAMA], {
		stdout: "pipe",
		stderr: "inherit",
	});
	procs.push(other);
	const reader = other.stdout.getReader();
	let at = "";
	while (!at.includes("\n")) {
		const { value, done } = await reader.read();
		if (done) throw new Error("the Ollama of the test ended");
		at += new TextDecoder().decode(value);
	}
	reader.releaseLock();
	at = at.trim();
	const proc = await daemon({ OLLAMA_AT: at, HANG: "1" });
	proc.kill("SIGINT");
	await Bun.sleep(200);
	proc.kill("SIGINT");
	expect(await exitWithin(proc, 1_000)).toBe(130);
	expect(await Bun.file(join(dir, "serve")).exists()).toBe(false);
	await Bun.sleep(100);
	expect(other.exitCode).toBeNull();
	expect(other.signalCode).toBeNull();
	expect((await fetch(`${at}/api/version`)).ok).toBe(true);
}, 15_000);

test("a start that waits a short time for a stop says nothing", async () => {
	hot.nightshiftStopping = Bun.sleep(50);
	const said = spyOn(console, "log");
	try {
		await afterStops();
		await Bun.sleep(3_200);
		expect(said).not.toHaveBeenCalled();
	} finally {
		said.mockRestore();
	}
}, 10_000);
