import { now } from "@nightshift/time";

export type OllamaChild = {
	exited: Promise<number | null>;
	kill(signal?: NodeJS.Signals): void;
	stdout?: ReadableStream<Uint8Array> | null;
	stderr?: ReadableStream<Uint8Array> | null;
};

export type SpawnOllama = (
	argv: string[],
	options: { env: Record<string, string> },
) => OllamaChild;

export type OllamaStarterOptions = {
	binary: () => string | null;
	spawn: SpawnOllama;
	answers: (signal: AbortSignal) => Promise<boolean>;
	env: Record<string, string | undefined>;
	modelsDir: string;
	host: string;
	onUp?: () => void;
	log?: (line: string) => void;
	firstWaitMs?: number;
	maxWaitMs?: number;
	stableMs?: number;
	stopWaitMs?: number;
	upWaitMs?: number;
};

const ERROR_LINE = /level=(ERROR|FATAL)|\bpanic:|^Error:|\bfatal error\b/i;

const PREFIX = "[ollama]";

export function createOllamaStarter(options: OllamaStarterOptions) {
	const {
		binary,
		spawn,
		answers,
		env,
		modelsDir,
		host,
		onUp,
		log = (line) => console.error(line),
		firstWaitMs = 1_000,
		maxWaitMs = 60_000,
		stableMs = 60_000,
		stopWaitMs = 1_000,
		upWaitMs = 30_000,
	} = options;

	let wanted = false;
	let child: OllamaChild | null = null;
	let loop: Promise<void> | null = null;
	let wake: (() => void) | null = null;
	let asking = new AbortController();
	let up = false;

	const sleep = (ms: number) =>
		new Promise<void>((resolve) => {
			const timer = setTimeout(resolve, ms);
			wake = () => {
				clearTimeout(timer);
				resolve();
			};
		}).finally(() => {
			wake = null;
		});

	async function forward(
		stream: ReadableStream<Uint8Array> | null | undefined,
	) {
		if (!stream) return;
		const decoder = new TextDecoder();
		let rest = "";
		try {
			for await (const chunk of stream) {
				rest += decoder.decode(chunk, { stream: true });
				const lines = rest.split("\n");
				rest = lines.pop() ?? "";
				for (const line of lines) {
					if (ERROR_LINE.test(line)) log(`${PREFIX} ${line.trim()}`);
				}
			}
		} catch {}
		if (ERROR_LINE.test(rest)) log(`${PREFIX} ${rest.trim()}`);
	}

	async function awaitUp(started: OllamaChild): Promise<boolean> {
		let ended = false;
		void started.exited.then(() => {
			ended = true;
		});
		const until = now() + upWaitMs;
		while (wanted && !ended && now() < until) {
			if (await answers(asking.signal)) return true;
			await new Promise((resolve) => setTimeout(resolve, 250));
		}
		return false;
	}

	async function keepRunning(): Promise<void> {
		let wait = firstWaitMs;
		while (wanted) {
			const program = binary();
			if (!program) {
				log(
					`${PREFIX} Night Shift did not start Ollama: no ollama program on PATH.`,
				);
				return;
			}
			const another = await answers(asking.signal);
			if (!wanted) return;
			if (another) {
				await sleep(maxWaitMs);
				continue;
			}
			const started = spawn([program, "serve"], {
				env: {
					...Object.fromEntries(
						Object.entries(env).filter(
							(entry): entry is [string, string] => entry[1] !== undefined,
						),
					),
					OLLAMA_HOST: host,
					OLLAMA_MODELS: modelsDir,
				},
			});
			child = started;
			const since = now();
			void forward(started.stdout);
			void forward(started.stderr);
			if (await awaitUp(started)) {
				up = true;
				onUp?.();
			}
			const code = await started.exited;
			up = false;
			child = null;
			if (!wanted) return;
			if (now() - since >= stableMs) wait = firstWaitMs;
			log(
				`${PREFIX} Ollama stopped (exit ${code ?? "signal"}). Night Shift starts it again in ${Math.round(wait / 1000)} s.`,
			);
			await sleep(wait);
			wait = Math.min(wait * 2, maxWaitMs);
		}
	}

	return {
		start(): void {
			wanted = true;
			if (asking.signal.aborted) asking = new AbortController();
			loop ??= keepRunning().finally(() => {
				loop = null;
			});
		},
		async stop(): Promise<void> {
			wanted = false;
			wake?.();
			asking.abort();
			const running = child;
			if (running) {
				running.kill("SIGTERM");
				const ended = await Promise.race([
					running.exited.then(() => true),
					new Promise<false>((resolve) =>
						setTimeout(() => resolve(false), stopWaitMs),
					),
				]);
				if (!ended) running.kill("SIGKILL");
			}
			await loop;
		},
		up(): boolean {
			return up;
		},
		wanted(): boolean {
			return wanted;
		},
	};
}

const kept = globalThis as { nightshiftOllamaGroups?: Set<number> };
kept.nightshiftOllamaGroups ??= new Set();
const startedGroups = kept.nightshiftOllamaGroups;

export function killStartedOllama(): void {
	for (const leader of startedGroups) {
		try {
			process.kill(-leader, "SIGKILL");
		} catch {}
	}
	startedGroups.clear();
}

export const bunSpawn: SpawnOllama = (argv, { env }) => {
	const proc = Bun.spawn(argv, {
		env,
		stdin: "ignore",
		stdout: "pipe",
		stderr: "pipe",
		detached: true,
	});
	startedGroups.add(proc.pid);
	void proc.exited.then(() => startedGroups.delete(proc.pid));
	return {
		exited: proc.exited,
		kill: (signal) => {
			try {
				process.kill(-proc.pid, signal);
			} catch {}
		},
		stdout: proc.stdout,
		stderr: proc.stderr,
	};
};
