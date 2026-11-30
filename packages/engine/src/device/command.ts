import { spawn } from "node:child_process";
import {
	closeSync,
	mkdirSync,
	mkdtempSync,
	openSync,
	readFileSync,
	rmSync,
	writeFileSync,
	writeSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { messageOf } from "@nightshift/refusal";

import { ARTIFACTS_ENV } from "./kept-files";
import type { Device, ExecEvent, ExecInput } from "./types";

export const LOG_TAIL_LINES = 60;
export const LOG_TAIL_BYTES = 8 * 1024;
const TAIL_BUFFER_CHARS = 64 * 1024;
const KILL_GRACE_MS = 2_000;
const ABANDON_MS = 1_000;

export type CommandResult = {
	exitCode: number | null;
	spawnError: string | null;
	refused: string | null;
	logTail: string;
	output: string | null;
};

export function tailOf(output: string): string {
	const trimmed = output.endsWith("\n") ? output.slice(0, -1) : output;
	let tail = trimmed.split("\n").slice(-LOG_TAIL_LINES).join("\n");
	const bytes = Buffer.from(tail, "utf8");
	if (bytes.length > LOG_TAIL_BYTES) {
		tail = bytes
			.subarray(bytes.length - LOG_TAIL_BYTES)
			.toString("utf8")
			.replace(/^�+/, "");
	}
	return tail;
}

export async function runCommand(
	device: Pick<Device, "exec">,
	input: ExecInput & {
		logPath: string;
		onOutput: (stream: "stdout" | "stderr", text: string) => void;
	},
): Promise<CommandResult> {
	const { logPath, onOutput, ...command } = input;
	mkdirSync(dirname(logPath), { recursive: true });
	const log = openSync(logPath, "a");
	let buffer = "";
	let exit: Omit<CommandResult, "logTail"> = {
		exitCode: null,
		spawnError: null,
		refused: null,
		output: null,
	};
	try {
		for await (const event of device.exec(command)) {
			if (event.type === "refused") {
				exit = { ...exit, refused: event.message };
				break;
			}
			if (event.type === "started") continue;
			if (event.type === "exit") {
				exit = {
					exitCode: event.exitCode,
					spawnError: event.spawnError,
					refused: null,
					output: event.output ?? null,
				};
				break;
			}
			writeSync(log, event.text);
			buffer = (buffer + event.text).slice(-TAIL_BUFFER_CHARS);
			onOutput(event.stream, event.text);
		}
	} catch (error) {
		exit = {
			exitCode: null,
			spawnError: messageOf(error),
			refused: null,
			output: null,
		};
	} finally {
		closeSync(log);
	}
	return { ...exit, logTail: tailOf(buffer) };
}

export async function* spawnCommand(
	input: ExecInput,
	scrubEnv: readonly string[] = [],
): AsyncGenerator<ExecEvent> {
	const { command, cwd, env, signal, outputFile = false, pid = false } = input;
	const inherited = { ...process.env };
	for (const name of scrubEnv) delete inherited[name];
	delete inherited[OUTPUT_ENV];
	delete inherited[ARTIFACTS_ENV];
	const queue: ExecEvent[] = [];
	let wake: (() => void) | null = null;
	const push = (event: ExecEvent) => {
		queue.push(event);
		const resolve = wake;
		wake = null;
		resolve?.();
	};
	const timers: ReturnType<typeof setTimeout>[] = [];
	let settled = false;
	let output: OutputFile | null = null;
	const finish = (exitCode: number | null, spawnError: string | null) => {
		if (settled) return;
		settled = true;
		for (const timer of timers) clearTimeout(timer);
		signal.removeEventListener("abort", onAbort);
		const written = output?.take();
		push({
			type: "exit",
			exitCode,
			spawnError,
			...(written === undefined ? {} : { output: written }),
		});
	};

	let child: ReturnType<typeof spawn> | undefined;
	const killGroup = (sig: NodeJS.Signals) => {
		if (child?.pid === undefined) return;
		try {
			process.kill(-child.pid, sig);
		} catch {
			try {
				child.kill(sig);
			} catch {}
		}
	};
	function onAbort() {
		killGroup("SIGTERM");
		timers.push(
			setTimeout(() => {
				killGroup("SIGKILL");
				timers.push(setTimeout(() => finish(null, null), ABANDON_MS));
			}, KILL_GRACE_MS),
		);
	}

	try {
		if (outputFile) output = openOutputFile();
		child = spawn("sh", ["-c", command], {
			cwd,
			env: {
				...inherited,
				...env,
				...(output ? { [OUTPUT_ENV]: output.path } : {}),
			},
			detached: true,
			stdio: ["ignore", "pipe", "pipe"],
		});
	} catch (error) {
		finish(null, messageOf(error));
	}

	if (child) {
		if (pid && child.pid !== undefined) {
			push({ type: "started", pid: child.pid });
		}
		const handle = (stream: "stdout" | "stderr") => (text: string) => {
			if (!settled) push({ type: "output", stream, text });
		};
		child.stdout?.setEncoding("utf8");
		child.stderr?.setEncoding("utf8");
		child.stdout?.on("data", handle("stdout"));
		child.stderr?.on("data", handle("stderr"));
		child.on("error", (error) => finish(null, messageOf(error)));
		child.on("close", (code) => finish(code, null));
		if (signal.aborted) onAbort();
		else signal.addEventListener("abort", onAbort, { once: true });
	}

	try {
		while (true) {
			const event = queue.shift();
			if (event === undefined) {
				await new Promise<void>((resolve) => {
					wake = resolve;
				});
				continue;
			}
			yield event;
			if (event.type === "exit") return;
		}
	} finally {
		if (!settled) {
			killGroup("SIGKILL");
			finish(null, null);
		}
	}
}

const OUTPUT_ENV = "NS_OUTPUT";

type OutputFile = { path: string; take: () => string };

function openOutputFile(): OutputFile {
	const dir = mkdtempSync(join(tmpdir(), "nightshift-output-"));
	const path = join(dir, "output.json");
	writeFileSync(path, "");
	let taken: string | null = null;
	return {
		path,
		take() {
			if (taken !== null) return taken;
			try {
				taken = readFileSync(path, "utf8");
			} catch {
				taken = "";
			}
			rmSync(dir, { recursive: true, force: true });
			return taken;
		},
	};
}
