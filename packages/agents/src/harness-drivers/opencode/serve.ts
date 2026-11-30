import { isRecord } from "@nightshift/flows";
import type { SandboxHandle, SandboxProvider } from "@tanstack/ai-sandbox";
import { shellQuoteAlways } from "../../port";

export function mergeConfig(
	base: Record<string, unknown>,
	over: Record<string, unknown>,
): Record<string, unknown> {
	const out: Record<string, unknown> = { ...base };
	for (const [key, value] of Object.entries(over)) {
		const current = out[key];
		out[key] =
			isRecord(current) && isRecord(value)
				? mergeConfig(current, value)
				: value;
	}
	return out;
}

const SERVE_COMMAND = /^opencode serve(?=\s|$)/;

export function rewriteServe(
	command: string,
	env: Record<string, string> | undefined,
	options: {
		executable: string;
		config: Record<string, unknown>;
		env?: Record<string, string>;
	},
): { command: string; env: Record<string, string> | undefined } {
	if (!SERVE_COMMAND.test(command)) return { command, env };
	let adapterConfig: Record<string, unknown> = {};
	try {
		const parsed: unknown = JSON.parse(env?.OPENCODE_CONFIG_CONTENT ?? "{}");
		if (isRecord(parsed)) adapterConfig = parsed;
	} catch {}
	return {
		command: command.replace(
			SERVE_COMMAND,
			`${shellQuoteAlways(options.executable)} serve`,
		),
		env: {
			...options.env,
			...env,
			OPENCODE_CONFIG_CONTENT: JSON.stringify(
				mergeConfig(options.config, adapterConfig),
			),
		},
	};
}

const READY_LINE = /opencode server listening on https?:\/\/\S+:(\d+)\s*$/;

async function* readyLines(
	output: AsyncIterable<string>,
	onPort: (port: number) => void,
): AsyncIterable<string> {
	let partial = "";
	for await (const chunk of output) {
		const lines = (partial + chunk).split("\n");
		partial = lines.pop() ?? "";
		for (const line of lines) {
			const port = READY_LINE.exec(line)?.[1];
			if (port !== undefined) onPort(Number(port));
			yield `${line}\n`;
		}
	}
	if (partial) yield partial;
}

export function withSpawnRewrite(
	provider: SandboxProvider,
	rewrite: (
		command: string,
		env: Record<string, string> | undefined,
	) => { command: string; env: Record<string, string> | undefined },
	killAfterAbortMs = 10_000,
): SandboxProvider {
	const wrap = (handle: SandboxHandle): SandboxHandle => {
		let served: number | undefined;
		const ports: SandboxHandle["ports"] = {
			connect: async (port) => {
				if (port !== 0) return handle.ports.connect(port);
				if (served === undefined)
					throw new Error("OpenCode did not say which port it listens on.");
				return handle.ports.connect(served);
			},
		};
		const process: SandboxHandle["process"] = {
			exec: (command, opts) => handle.process.exec(command, opts),
			spawn: async (command, opts) => {
				const next = rewrite(command, opts?.env);
				const { signal, ...rest } = opts ?? {};
				const spawned = await handle.process.spawn(next.command, {
					...rest,
					...(next.env ? { env: next.env } : {}),
				});
				if (signal) {
					const kill = () => {
						const timer = setTimeout(
							() => void spawned.kill().catch(() => {}),
							killAfterAbortMs,
						);
						timer.unref?.();
						void spawned.wait().then(
							() => clearTimeout(timer),
							() => clearTimeout(timer),
						);
					};
					if (signal.aborted) kill();
					else signal.addEventListener("abort", kill, { once: true });
				}
				return {
					pid: spawned.pid,
					stdout: readyLines(spawned.stdout, (port) => {
						served = port;
					}),
					stderr: spawned.stderr,
					stdin: spawned.stdin,
					wait: () => spawned.wait(),
					kill: (signal) => spawned.kill(signal),
				};
			},
		};
		return new Proxy(handle, {
			get(target, prop) {
				if (prop === "process") return process;
				if (prop === "ports") return ports;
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
