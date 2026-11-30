import type { Subprocess } from "bun";

import type { SetupProcesses } from "../../application/ports";
import {
	asksForCode,
	plainText,
	saysSignedIn,
	signInAddress,
	tailOf,
} from "../../domain/setup-output";
import type {
	InstallEnd,
	RunningInstall,
	RunningSignIn,
	SetupFacts,
	SignInEnd,
	SignInSight,
} from "../../domain/setup-runs";

export type SetupProcess = {
	write(text: string): void;
	stop(): void;
	exited: Promise<number>;
};

export type SetupSpawnOptions = {
	cwd: string;
	env: Readonly<Record<string, string | undefined>>;
	io: "pipes" | "terminal";
	input: boolean;
	onOutput(text: string): void;
};

export type SetupSpawn = (
	argv: readonly string[],
	options: SetupSpawnOptions,
) => SetupProcess;

const DRAIN_MS = 1_000;
const KILL_AFTER_MS = 3_000;
export const INSTALL_TIMEOUT_MS = 10 * 60_000;
export const SIGN_IN_TIMEOUT_MS = 10 * 60_000;
const OUTPUT_TAIL_CHARS = 2_000;
const OUTPUT_KEPT_CHARS = 32_000;
const READ_CHARS = 16_000;
const AFTER_SUCCESS_MS = 5_000;

export const systemSpawn: SetupSpawn = (argv, options) => {
	const decoder = new TextDecoder();
	const env = { ...options.env };
	if (options.io === "terminal") {
		const proc = Bun.spawn([...argv], {
			cwd: options.cwd,
			env,
			terminal: {
				cols: 4096,
				rows: 40,
				data: (_terminal, data) =>
					options.onOutput(decoder.decode(data, { stream: true })),
			},
		});
		return {
			write: (text) => {
				if (proc.terminal && !proc.terminal.closed) proc.terminal.write(text);
			},
			stop: () => stopGroup(proc),
			exited: proc.exited.then((code) => {
				proc.terminal?.close();
				return code;
			}),
		};
	}
	const read = async (stream: ReadableStream<Uint8Array>) => {
		const own = new TextDecoder();
		for await (const chunk of stream) {
			options.onOutput(own.decode(chunk, { stream: true }));
		}
	};
	const finish = async (proc: {
		stdout: ReadableStream<Uint8Array>;
		stderr: ReadableStream<Uint8Array>;
		exited: Promise<number>;
	}): Promise<number> => {
		const reading = Promise.all([read(proc.stdout), read(proc.stderr)]);
		const code = await proc.exited;
		await Promise.race([reading.catch(() => {}), Bun.sleep(DRAIN_MS)]);
		return code;
	};
	if (options.input) {
		const proc = Bun.spawn([...argv], {
			cwd: options.cwd,
			env,
			stdin: "pipe",
			stdout: "pipe",
			stderr: "pipe",
			detached: true,
		});
		return {
			write: (text) => {
				try {
					proc.stdin.write(text);
					proc.stdin.flush();
				} catch {}
			},
			stop: () => stopGroup(proc),
			exited: finish(proc),
		};
	}
	const proc = Bun.spawn([...argv], {
		cwd: options.cwd,
		env,
		stdin: "ignore",
		stdout: "pipe",
		stderr: "pipe",
		detached: true,
	});
	return {
		write: () => {},
		stop: () => stopGroup(proc),
		exited: finish(proc),
	};
};

function stopGroup(proc: Subprocess): void {
	const signal = (name: "SIGTERM" | "SIGKILL") => {
		try {
			process.kill(-proc.pid, name);
		} catch {
			if (proc.exitCode === null && proc.signalCode === null) {
				proc.kill(name);
			}
		}
	};
	signal("SIGTERM");
	setTimeout(() => signal("SIGKILL"), KILL_AFTER_MS).unref();
}

export function startInstall(input: {
	command: string;
	extraEnv?: Readonly<Record<string, string>>;
	spawn: SetupSpawn;
	home: string;
	env: Readonly<Record<string, string | undefined>>;
	timeoutMs?: number;
}): RunningInstall {
	const { command, spawn, home, env } = input;
	let output = "";
	let stopped: "timeout" | "stop" | null = null;
	const proc = spawn(["/bin/sh", "-c", command], {
		cwd: home,
		env: { ...env, ...input.extraEnv },
		io: "pipes",
		input: false,
		onOutput: (text) => {
			output = (output + text).slice(-OUTPUT_KEPT_CHARS);
		},
	});
	const timer = setTimeout(() => {
		stopped = "timeout";
		proc.stop();
	}, input.timeoutMs ?? INSTALL_TIMEOUT_MS);
	const tail = () => tailOf(plainText(output), OUTPUT_TAIL_CHARS);
	const ended = proc.exited.then(
		(code): InstallEnd => {
			clearTimeout(timer);
			if (stopped === "stop") return { kind: "stopped" };
			if (stopped === "timeout") return { kind: "timed-out", output: tail() };
			return code === 0
				? { kind: "done", output: tail() }
				: { kind: "failed", code, output: tail() };
		},
		(): InstallEnd => {
			clearTimeout(timer);
			return { kind: "failed", code: -1, output: tail() };
		},
	);
	return {
		stop: () => {
			if (stopped) return;
			stopped = "stop";
			proc.stop();
		},
		ended,
	};
}

export function startSignIn(input: {
	program: string;
	setup: SetupFacts;
	spawn: SetupSpawn;
	home: string;
	env: Readonly<Record<string, string | undefined>>;
	onSight(sight: SignInSight): void;
	timeoutMs?: number;
}): RunningSignIn {
	const { setup, spawn } = input;
	const enter = setup.signInIo === "terminal" ? "\r" : "\n";
	let output = "";
	let sight: SignInSight = { url: null, codeNeeded: false };
	let stopped: "timeout" | "stop" | null = null;
	let afterSuccess: Timer | null = null;
	let proc: SetupProcess | null = null;

	const read = (text: string) => {
		output = (output + text).slice(-READ_CHARS);
		const plain = plainText(output);
		const next: SignInSight = {
			url: sight.url ?? signInAddress(plain, setup.signInHosts),
			codeNeeded: sight.codeNeeded || asksForCode(plain),
		};
		if (next.url !== sight.url || next.codeNeeded !== sight.codeNeeded) {
			sight = next;
			input.onSight(sight);
		}
		if (!afterSuccess && saysSignedIn(plain)) {
			proc?.write(enter);
			afterSuccess = setTimeout(() => proc?.stop(), AFTER_SUCCESS_MS);
		}
	};

	const started = spawn([input.program, ...setup.signIn], {
		cwd: input.home,
		env: { ...input.env, NO_COLOR: "1" },
		io: setup.signInIo,
		input: true,
		onOutput: read,
	});
	proc = started;
	const timer = setTimeout(() => {
		stopped = "timeout";
		started.stop();
	}, input.timeoutMs ?? SIGN_IN_TIMEOUT_MS);
	const end = (): void => {
		clearTimeout(timer);
		if (afterSuccess) clearTimeout(afterSuccess);
		output = "";
	};
	const ended = started.exited.then(
		(code): SignInEnd => {
			end();
			if (stopped === "stop") return { kind: "stopped" };
			if (stopped === "timeout") return { kind: "timed-out" };
			return { kind: "exited", code };
		},
		(): SignInEnd => {
			end();
			return { kind: "exited", code: -1 };
		},
	);
	return {
		sendCode: (code) => {
			output = "";
			if (sight.codeNeeded) {
				sight = { ...sight, codeNeeded: false };
				input.onSight(sight);
			}
			started.write(`${code}${enter}`);
		},
		stop: () => {
			if (stopped) return;
			stopped = "stop";
			started.stop();
		},
		ended,
	};
}

export function setupProcessesOver(
	spawn: SetupSpawn,
	timeouts: { installTimeoutMs?: number; signInTimeoutMs?: number } = {},
): SetupProcesses {
	return {
		startInstall: (input) =>
			startInstall({
				...input,
				spawn,
				timeoutMs: input.timeoutMs ?? timeouts.installTimeoutMs,
			}),
		startSignIn: (input) =>
			startSignIn({
				...input,
				spawn,
				timeoutMs: input.timeoutMs ?? timeouts.signInTimeoutMs,
			}),
	};
}

export function bunSetupProcesses(
	timeouts: { installTimeoutMs?: number; signInTimeoutMs?: number } = {},
): SetupProcesses {
	return setupProcessesOver(systemSpawn, timeouts);
}
