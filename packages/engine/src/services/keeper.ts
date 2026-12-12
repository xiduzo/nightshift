import { closeSync, mkdirSync, openSync, writeSync } from "node:fs";
import { dirname } from "node:path";
import type { JsonValue } from "@nightshift/flows";
import { messageOf } from "@nightshift/refusal";

import { type Device, runCommand, tailOf } from "../device";
import type {
	ServiceBringUp as BringUp,
	ServiceBroughtUp as BroughtUp,
	ServiceRunner,
	StopService,
} from "../graph";
import {
	type Scope,
	type ServiceHold,
	type ServiceSpec,
	scopeKey,
} from "../log";
import { readServiceLog } from "./log";

export type ServiceKeeper = ServiceRunner;

const STOP_COMMAND_MS = 2 * 60_000;
const STOP_WAIT_MS = 5_000;
const PROBE_MS = 10_000;
const DEV_NULL = "/dev/null";
const NO_ANSWER = "no-answer" as const;

type Running = {
	device: Device;
	cwd: string;
	spec: ServiceSpec;
	logPath: string;
	controller: AbortController;
	exit: { code: number | null; reason: string | null } | null;
	closed: Promise<void>;
};

const keyOf = (runId: string, scope: Scope | null, nodeId: string) =>
	`${runId}\u0000${scopeKey(scope)}\u0000${nodeId}`;

export function createServiceKeeper(deps: {
	now(): number;
	secondMs?: number;
	fetch?: typeof fetch;
}): ServiceKeeper {
	const secondMs = deps.secondMs ?? 1_000;
	const fetchUrl = deps.fetch ?? fetch;
	const running = new Map<string, Running>();

	async function bringUp(input: BringUp): Promise<BroughtUp> {
		const key = keyOf(input.runId, input.scope, input.nodeId);
		const before = running.get(key);
		if (before) await stopRunning(key, before);
		const started = launch(input);
		running.set(key, started.process);
		const { spec } = input;
		const deadline = deps.now() + spec.timeoutMinutes * 60 * secondMs;
		const tail = () => tailOf(readServiceLog(input.logPath) ?? "");
		const failed = async (reason: string): Promise<BroughtUp> => {
			await stopRunning(key, started.process);
			return { kind: "failed", reason, logTail: tail() };
		};
		const answered = new AbortController();
		const pid = await Promise.race([
			started.pid,
			pause(
				deadline - deps.now(),
				AbortSignal.any([input.signal, answered.signal]),
			).then(() => NO_ANSWER),
		]);
		answered.abort();
		if (pid === NO_ANSWER) {
			if (input.signal.aborted) {
				await stopRunning(key, started.process);
				return { kind: "aborted", logTail: tail() };
			}
			return failed(
				`The service was not ready after ${minutesText(spec.timeoutMinutes)}. Its computer did not answer.`,
			);
		}
		if (started.process.exit && started.process.exit.code !== 0) {
			return failed(
				started.process.exit.reason ??
					`The service ended with code ${started.process.exit.code} before it was ready.`,
			);
		}
		const startedAt =
			pid === null ? null : await processStart(input.device, input.cwd, pid);
		await input.onStarted({ pid, startedAt });

		let last: string | null = null;
		while (true) {
			if (input.signal.aborted) {
				await stopRunning(key, started.process);
				return { kind: "aborted", logTail: tail() };
			}
			const exit = started.process.exit;
			if (exit && exit.code !== 0) {
				return failed(
					exit.reason ??
						(exit.code === null
							? "The service stopped before it was ready."
							: `The service ended with code ${exit.code} before it was ready.`),
				);
			}
			const answer = await probe(input);
			if (answer.kind === "ready") {
				return {
					kind: "ready",
					...(answer.data !== undefined ? { data: answer.data } : {}),
					logTail: tail(),
				};
			}
			if (answer.kind === "broken") return failed(answer.reason);
			last = answer.reason;
			if (deps.now() >= deadline) {
				return failed(
					`The service was not ready after ${minutesText(spec.timeoutMinutes)}.${last ? ` ${last}` : ""}`,
				);
			}
			await pause(spec.everySeconds * secondMs, input.signal);
		}
	}

	function launch(input: BringUp): {
		process: Running;
		pid: Promise<number | null>;
	} {
		const controller = new AbortController();
		let settlePid: (pid: number | null) => void = () => {};
		const pid = new Promise<number | null>((resolve) => {
			settlePid = resolve;
		});
		const process: Running = {
			device: input.device,
			cwd: input.cwd,
			spec: input.spec,
			logPath: input.logPath,
			controller,
			exit: null,
			closed: Promise.resolve(),
		};
		process.closed = (async () => {
			mkdirSync(dirname(input.logPath), { recursive: true });
			const log = openSync(input.logPath, "a");
			try {
				for await (const event of input.device.exec({
					command: input.spec.start,
					cwd: input.cwd,
					env: input.spec.env,
					...(input.spec.secrets && input.spec.secrets.length > 0
						? { secrets: input.spec.secrets }
						: {}),
					pid: true,
					signal: controller.signal,
				})) {
					if (event.type === "started") {
						settlePid(event.pid);
						continue;
					}
					if (event.type === "refused") {
						process.exit = { code: null, reason: event.message };
						break;
					}
					if (event.type === "exit") {
						process.exit = {
							code: event.exitCode,
							reason: event.spawnError
								? `The service could not start: ${event.spawnError}`
								: null,
						};
						break;
					}
					writeSync(log, event.text);
				}
			} catch (error) {
				process.exit = {
					code: null,
					reason: `The service could not start: ${messageOf(error)}`,
				};
			} finally {
				closeSync(log);
				process.exit ??= { code: null, reason: null };
				settlePid(null);
			}
		})();
		return { process, pid };
	}

	async function probe(
		input: BringUp,
	): Promise<
		| { kind: "ready"; data?: JsonValue }
		| { kind: "not-yet"; reason: string | null }
		| { kind: "broken"; reason: string }
	> {
		const { ready } = input.spec;
		const signal = AbortSignal.any([
			input.signal,
			AbortSignal.timeout(PROBE_MS),
		]);
		if ("url" in ready && input.here) {
			try {
				const response = await fetchUrl(ready.url, { signal });
				await response.body?.cancel();
				return response.ok
					? { kind: "ready" }
					: {
							kind: "not-yet",
							reason: `The address answered ${response.status}.`,
						};
			} catch {
				return { kind: "not-yet", reason: "The address did not answer." };
			}
		}
		const command =
			"url" in ready
				? `curl -fsS -o /dev/null --max-time ${PROBE_MS / 1000} "$NS_READY_URL"`
				: ready.command;
		const result = await runCommand(input.device, {
			command,
			cwd: input.cwd,
			env: {
				...input.spec.env,
				...("url" in ready ? { NS_READY_URL: ready.url } : {}),
			},
			...(input.spec.secrets && input.spec.secrets.length > 0
				? { secrets: input.spec.secrets }
				: {}),
			outputFile: true,
			logPath: DEV_NULL,
			signal,
			onOutput: () => {},
		});
		if (result.refused !== null)
			return { kind: "broken", reason: result.refused };
		if (result.exitCode !== 0) {
			const said = result.logTail.split("\n").at(-1)?.trim() ?? "";
			return {
				kind: "not-yet",
				reason:
					result.exitCode === null
						? null
						: `The last check ended with code ${result.exitCode}${said ? `: ${said}` : "."}`,
			};
		}
		const written = result.output?.trim() ?? "";
		if (written === "") return { kind: "ready" };
		try {
			return { kind: "ready", data: JSON.parse(written) as JsonValue };
		} catch {
			return {
				kind: "broken",
				reason: "The data the ready command wrote is not valid JSON.",
			};
		}
	}

	async function stopRunning(key: string, process: Running): Promise<void> {
		if (running.get(key) === process) running.delete(key);
		try {
			if (process.spec.stop !== null) {
				await stopCommand(process.device, process, process.spec.stop);
			}
		} finally {
			process.controller.abort();
			await Promise.race([process.closed, delay(STOP_WAIT_MS)]);
		}
	}

	async function stopCommand(
		device: Device,
		at: { cwd: string; spec: ServiceSpec; logPath: string },
		command: string,
	): Promise<void> {
		await runCommand(device, {
			command,
			cwd: at.cwd,
			env: at.spec.env,
			...(at.spec.secrets && at.spec.secrets.length > 0
				? { secrets: at.spec.secrets }
				: {}),
			logPath: at.logPath,
			signal: AbortSignal.timeout(STOP_COMMAND_MS),
			onOutput: () => {},
		});
	}

	async function stopRecorded(
		service: ServiceHold,
		device: Device,
	): Promise<void> {
		if (service.spec.stop !== null) {
			await stopCommand(device, service, service.spec.stop);
		}
		if (service.pid === null) return;
		await runCommand(device, {
			command: KILL_GROUP,
			cwd: service.cwd,
			env: {
				NS_SERVICE_PID: String(service.pid),
				NS_SERVICE_STARTED: service.startedAt ?? "",
			},
			logPath: service.logPath,
			signal: AbortSignal.timeout(STOP_WAIT_MS * 3),
			onOutput: () => {},
		});
	}

	async function stop(
		runId: string,
		services: readonly StopService[],
	): Promise<void> {
		for (const { service, device } of services) {
			const key = keyOf(runId, service.scope, service.nodeId);
			try {
				const process = running.get(key);
				if (process) await stopRunning(key, process);
				else if (device) await stopRecorded(service, device);
				else {
					console.warn(
						`[engine] run ${runId} cannot reach the device of its service "${service.nodeId}" to stop it`,
					);
				}
			} catch (error) {
				console.warn(
					`[engine] run ${runId} could not stop its service "${service.nodeId}"`,
					error,
				);
			}
		}
	}

	return {
		bringUp,
		stop,
		tail: (logPath) => tailOf(readServiceLog(logPath) ?? ""),
	};
}

const KILL_GROUP = [
	'p="$NS_SERVICE_PID"',
	'[ -n "$NS_SERVICE_STARTED" ] || exit 0',
	'now="$(ps -o lstart= -p "$p" 2>/dev/null | sed -e "s/^ *//" -e "s/ *$//")"',
	'[ "$now" = "$NS_SERVICE_STARTED" ] || exit 0',
	'kill -TERM "-$p" 2>/dev/null || exit 0',
	"i=0",
	'while kill -0 "-$p" 2>/dev/null && [ "$i" -lt 20 ]; do sleep 0.25; i=$((i + 1)); done',
	'kill -KILL "-$p" 2>/dev/null',
	"exit 0",
].join("\n");

async function processStart(
	device: Device,
	cwd: string,
	pid: number,
): Promise<string | null> {
	let out = "";
	const result = await runCommand(device, {
		command: 'ps -o lstart= -p "$NS_SERVICE_PID"',
		cwd,
		env: { NS_SERVICE_PID: String(pid) },
		logPath: DEV_NULL,
		signal: AbortSignal.timeout(PROBE_MS),
		onOutput: (stream, text) => {
			if (stream === "stdout") out += text;
		},
	});
	const started = out.trim();
	return result.exitCode === 0 && started !== "" ? started : null;
}

function minutesText(minutes: number): string {
	return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		if (signal.aborted) return resolve();
		const timer = setTimeout(done, ms);
		function done() {
			clearTimeout(timer);
			signal.removeEventListener("abort", done);
			resolve();
		}
		signal.addEventListener("abort", done, { once: true });
	});
}
