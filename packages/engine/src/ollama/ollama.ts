import { join } from "node:path";
import { findProgram } from "@nightshift/agents/types";
import { Ollama } from "ollama";
import { type OllamaEmbedder, ollamaEmbedder } from "./embedder";
import {
	knowledgeModel,
	OLLAMA_LOCAL,
	type OllamaEndpoint,
	resolveOllamaEndpoint,
} from "./endpoint";
import type { OllamaSecretsPort, OllamaSettingsPort } from "./ports";
import { createOllamaPulls } from "./pulls";
import { bunSpawn, createOllamaStarter, type SpawnOllama } from "./starter";

export type OllamaStatus = {
	where: string | null;
	from: OllamaEndpoint["from"];
	started: boolean;
	installed: boolean;
	answers: boolean;
	model: string;
	hasModel: boolean;
	download: { percent: number; running: boolean; error: string | null } | null;
	missingSecrets: string[];
};

export type OllamaModel = {
	name: string;
	size: number;
	embedding: boolean | null;
};

const ASK_TIMEOUT_MS = 3_000;

export type OllamaService = Awaited<ReturnType<typeof createOllama>>;

export async function createOllama(deps: {
	dataDir: string;
	settings: Pick<OllamaSettingsPort, "current" | "view" | "onChange">;
	secrets: Pick<OllamaSecretsPort, "expandEnv" | "onSecretsChange">;
	env: Record<string, string | undefined>;
	spawn?: SpawnOllama;
	which?: (name: string) => string | null;
	fetch?: typeof fetch;
	log?: (line: string) => void;
}) {
	const {
		dataDir,
		settings,
		secrets,
		env,
		spawn = bunSpawn,
		which = (name) => findProgram(name),
		fetch: fetchImpl = fetch,
		log = (line) => console.info(line),
	} = deps;

	let endpoint: OllamaEndpoint = await resolveOllamaEndpoint({
		settings,
		secrets,
	});

	function clientFor(
		at: OllamaEndpoint,
		timeoutMs?: number,
		stop?: AbortSignal,
	): Ollama {
		return new Ollama({
			host: at.address,
			headers: at.headers,
			fetch: ((input: string | URL | Request, init?: RequestInit) => {
				const signals = [
					...(timeoutMs ? [AbortSignal.timeout(timeoutMs)] : []),
					...(stop ? [stop] : []),
				];
				return fetchImpl(input, {
					...init,
					...(signals.length > 0 ? { signal: AbortSignal.any(signals) } : {}),
				});
			}) as typeof fetch,
		});
	}

	async function answersAt(
		at: OllamaEndpoint,
		stop?: AbortSignal,
	): Promise<boolean> {
		try {
			await clientFor(at, ASK_TIMEOUT_MS, stop).version();
			return true;
		} catch {
			return false;
		}
	}

	async function listAt(at: OllamaEndpoint): Promise<OllamaModel[]> {
		const { models } = await clientFor(at, ASK_TIMEOUT_MS).list();
		return models.map((m) => {
			const capabilities = (m as { capabilities?: unknown }).capabilities;
			return {
				name: m.name,
				size: m.size,
				embedding: Array.isArray(capabilities)
					? capabilities.includes("embedding")
					: null,
			};
		});
	}

	const has = (models: OllamaModel[], model: string) =>
		models.some((m) => m.name === model || m.name === `${model}:latest`);

	let downloads = 0;

	const pulls = createOllamaPulls({
		client: async () => clientFor(endpoint),
		onDone: () => {
			downloads += 1;
		},
		log,
	});

	const local: OllamaEndpoint = {
		address: OLLAMA_LOCAL,
		headers: {},
		secretValues: [],
		missing: [],
		where: null,
		from: "local",
	};

	async function ensureModel(): Promise<void> {
		if (!starter.up() || endpoint.from !== "local") return;
		const model = knowledgeModel(settings);
		try {
			if (!has(await listAt(endpoint), model)) pulls.pull(model);
		} catch {}
	}

	const starter = createOllamaStarter({
		binary: () => which("ollama"),
		spawn,
		answers: (stop) => answersAt(local, stop),
		env,
		modelsDir: join(dataDir, "ollama"),
		host: new URL(OLLAMA_LOCAL).host,
		onUp: () => void ensureModel(),
		log: (line) => console.error(line),
	});

	function shouldStart(): boolean {
		const s = settings.current();
		if (s.ollama === "off") return false;
		if (endpoint.from !== "local") return false;
		return s.ollama === "on" || s.host;
	}

	let stopped = false;
	async function apply(): Promise<void> {
		if (stopped) return;
		endpoint = await resolveOllamaEndpoint({ settings, secrets });
		if (stopped) return;
		if (shouldStart()) {
			starter.start();
			void ensureModel();
		} else if (starter.wanted()) {
			await starter.stop();
		}
	}
	let applying: Promise<void> = Promise.resolve();
	const reapply = () => {
		applying = applying.then(apply).catch((error) => {
			console.warn("[ollama] the settings did not apply:", error);
		});
	};
	const offSettings = settings.onChange(reapply);
	const offSecrets = secrets.onSecretsChange(reapply);
	await apply();

	let made: { key: string; meaning: OllamaEmbedder } | null = null;

	return {
		endpoint(): OllamaEndpoint {
			return endpoint;
		},
		meaning(): OllamaEmbedder | null {
			if (settings.current().ollama === "off") return null;
			const model = knowledgeModel(settings);
			const key = JSON.stringify([
				model,
				endpoint.address,
				endpoint.headers,
				downloads,
			]);
			if (made?.key !== key) {
				made = {
					key,
					meaning: ollamaEmbedder({
						model,
						address: endpoint.address,
						headers: endpoint.headers,
						where: endpoint.where,
						downloading: () => pulls.percent(model),
						fetch: fetchImpl,
					}),
				};
			}
			return made.meaning;
		},
		async status(model = knowledgeModel(settings)): Promise<OllamaStatus> {
			const at = endpoint;
			let answers = false;
			let models: OllamaModel[] = [];
			try {
				models = await listAt(at);
				answers = true;
			} catch {}
			const pull = pulls.of(model);
			return {
				where: at.where,
				from: at.from,
				started: starter.up(),
				installed: which("ollama") !== null,
				answers,
				model,
				hasModel: has(models, model),
				download:
					pull && (pull.running || pull.error)
						? {
								percent: pull.percent,
								running: pull.running,
								error: pull.error,
							}
						: null,
				missingSecrets: at.missing,
			};
		},
		async models(): Promise<OllamaModel[]> {
			try {
				return (await listAt(endpoint)).filter((m) => m.embedding !== false);
			} catch {
				return [];
			}
		},
		pull(model: string): void {
			pulls.pull(model);
		},
		cancelPull(model: string): Promise<void> {
			return pulls.cancel(model);
		},
		refresh(): Promise<void> {
			reapply();
			return applying;
		},
		async stop(): Promise<void> {
			stopped = true;
			offSettings();
			offSecrets();
			await applying;
			await pulls.stop();
			await starter.stop();
		},
	};
}
