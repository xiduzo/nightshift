import { existsSync } from "node:fs";
import { findProgram } from "@nightshift/agents/types";
import { Refusal } from "@nightshift/refusal";

export type GitResult = {
	exitCode: number;
	stdout: string;
	stderr: string;
	timedOut?: boolean;
	cut?: boolean;
};

export type GitRunOptions = {
	env?: Record<string, string>;
	timeoutMs?: number;
	maxOutputBytes?: number;
	input?: string;
};

export type GitInstall =
	| { kind: "started" }
	| { kind: "command"; command: string }
	| { kind: "manual"; url: string };

export type Git = {
	run(cwd: string, args: string[], options?: GitRunOptions): Promise<GitResult>;
	probe(): Promise<string | null>;
	install(): Promise<GitInstall>;
};

export type GitInstaller = Pick<Git, "install">;

const GIT_FAILED =
	"A git command failed in the project folder. Night Shift saved the details.";

export class GitError extends Error {
	constructor(
		readonly args: readonly string[],
		readonly exitCode: number,
		readonly stderr: string,
	) {
		super(GIT_FAILED);
		this.name = "GitError";
	}
}

export class GitNotInstalledError extends Refusal {
	constructor() {
		super(
			"conflict",
			"Git is not installed on this computer. Install git, then try again.",
		);
		this.name = "GitNotInstalledError";
	}
}

export async function gitOrThrow(
	git: Git,
	cwd: string,
	args: string[],
): Promise<string> {
	const result = await git.run(cwd, args);
	if (result.exitCode !== 0) {
		throw new GitError(args, result.exitCode, result.stderr);
	}
	return result.stdout;
}

const leakingGitVariables = [
	"GIT_DIR",
	"GIT_WORK_TREE",
	"GIT_INDEX_FILE",
	"GIT_PREFIX",
	"GIT_COMMON_DIR",
	"GIT_OBJECT_DIRECTORY",
	"GIT_ALTERNATE_OBJECT_DIRECTORIES",
];

function gitEnv(): Record<string, string> {
	const env: Record<string, string> = {};
	for (const [key, value] of Object.entries(process.env)) {
		if (value === undefined || leakingGitVariables.includes(key)) continue;
		env[key] = value;
	}
	return env;
}

const APPLE_GIT_STUB = "/usr/bin/git";
const APPLE_TOOLS = "/var/db/xcode_select_link";

export function gitBehindStub(program: string, tools = APPLE_TOOLS): string {
	if (program !== APPLE_GIT_STUB || process.env.DEVELOPER_DIR) return program;
	const git = `${tools}/usr/bin/git`;
	return existsSync(git) ? git : program;
}

async function runGit(
	cwd: string,
	args: string[],
	options: GitRunOptions = {},
): Promise<GitResult> {
	const program = findProgram("git");
	if (program === null) throw new GitNotInstalledError();
	return runProcess([gitBehindStub(program), ...args], cwd, options);
}

export async function runProcess(
	argv: string[],
	cwd: string,
	options: GitRunOptions = {},
): Promise<GitResult> {
	const proc = Bun.spawn(argv, {
		cwd,
		env: { ...gitEnv(), ...options.env },
		stdin: options.input === undefined ? "ignore" : Buffer.from(options.input),
		stdout: "pipe",
		stderr: "pipe",
		...(options.timeoutMs ? { timeout: options.timeoutMs } : {}),
	});
	const [out, stderr, exitCode] = await Promise.all([
		readUpTo(proc.stdout, options.maxOutputBytes, () => proc.kill()),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	const timedOut =
		Boolean(options.timeoutMs) && proc.signalCode !== null && !out.cut;
	return {
		exitCode,
		stdout: out.text.trim(),
		stderr: stderr.trim(),
		...(timedOut ? { timedOut: true } : {}),
		...(out.cut ? { cut: true } : {}),
	};
}

async function readUpTo(
	stream: ReadableStream<Uint8Array>,
	max: number | undefined,
	stop: () => void,
): Promise<{ text: string; cut: boolean }> {
	if (max === undefined) {
		return { text: await new Response(stream).text(), cut: false };
	}
	const reader = stream.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		if (size + value.length > max) {
			chunks.push(value.subarray(0, max - size));
			stop();
			await reader.cancel().catch(() => {});
			return {
				text: new TextDecoder().decode(Buffer.concat(chunks)),
				cut: true,
			};
		}
		chunks.push(value);
		size += value.length;
	}
	return { text: new TextDecoder().decode(Buffer.concat(chunks)), cut: false };
}

const PROBE_RETRY_MS = [200, 1_000, null] as const;

async function probeGit(): Promise<string | null> {
	const path = findProgram("git");
	if (path === null) return null;
	if (process.platform === "darwin" && path === APPLE_GIT_STUB) {
		const tools = Bun.spawnSync(["xcode-select", "-p"], {
			env: process.env,
			stdout: "ignore",
			stderr: "ignore",
		});
		if (tools.exitCode !== 0) return null;
	}
	for (const pause of PROBE_RETRY_MS) {
		const version = await runGit(process.cwd(), ["--version"]).catch(
			() => null,
		);
		if (version?.exitCode === 0) return version.stdout;
		if (pause === null) break;
		await Bun.sleep(pause);
	}
	return null;
}

export const GIT_DOWNLOAD_URL = "https://git-scm.com/downloads";

type InstallerDeps = {
	platform: NodeJS.Platform;
	which: (name: string) => string | null;
	run: (argv: string[]) => Promise<{ exitCode: number; stderr: string }>;
};

async function runProgram(
	argv: string[],
): Promise<{ exitCode: number; stderr: string }> {
	const proc = Bun.spawn(argv, {
		env: process.env,
		stdin: "ignore",
		stdout: "ignore",
		stderr: "pipe",
	});
	const [stderr, exitCode] = await Promise.all([
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	return { exitCode, stderr: stderr.trim() };
}

const INSTALL_COMMANDS: Partial<
	Record<NodeJS.Platform, { program: string; command: string }[]>
> = {
	darwin: [{ program: "brew", command: "brew install git" }],
	linux: [
		{ program: "apt-get", command: "sudo apt-get install git" },
		{ program: "dnf", command: "sudo dnf install git" },
		{ program: "pacman", command: "sudo pacman -S git" },
		{ program: "zypper", command: "sudo zypper install git" },
		{ program: "brew", command: "brew install git" },
	],
	win32: [
		{
			program: "winget",
			command: "winget install --id Git.Git -e --source winget",
		},
	],
};

export function systemGitInstaller(
	deps: InstallerDeps = {
		platform: process.platform,
		which: (name) => findProgram(name),
		run: runProgram,
	},
): GitInstaller {
	const command = (): GitInstall => {
		const found = (INSTALL_COMMANDS[deps.platform] ?? []).find(
			(entry) => deps.which(entry.program) !== null,
		);
		return found
			? { kind: "command", command: found.command }
			: { kind: "manual", url: GIT_DOWNLOAD_URL };
	};
	return {
		async install() {
			if (deps.platform === "darwin" && deps.which("xcode-select") !== null) {
				const result = await deps.run(["xcode-select", "--install"]);
				if (result.exitCode === 0) return { kind: "started" };
			}
			return command();
		},
	};
}

export function systemGit(): Git {
	return {
		run: runGit,
		probe: probeGit,
		install: () => systemGitInstaller().install(),
	};
}
