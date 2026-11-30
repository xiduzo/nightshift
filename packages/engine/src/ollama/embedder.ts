import {
	Embeddings,
	type EmbeddingsInterface,
} from "@langchain/core/embeddings";
import { OllamaEmbeddings } from "@langchain/ollama";
import { now as timeNow } from "@nightshift/time";

type EmbedderReady = "ready" | "no-ollama" | "no-model" | "downloading";

export type OllamaEmbedder = {
	model: string;
	embeddings: EmbeddingsInterface;
	ready(): Promise<EmbedderReady>;
	where: string | null;
	downloaded(): number | null;
};

const NUM_CTX = 2048;
const PROBE_TIMEOUT_MS = 2_000;
const PROBE_TTL_MS = 15_000;
const PACE_MS = 1_500;
const PACE_MAX = 32;

export class PacedEmbeddings extends Embeddings {
	private size = 4;
	private queries: Promise<unknown>[] = [];
	constructor(
		readonly inner: EmbeddingsInterface,
		private readonly paceMs = PACE_MS,
		private readonly now: () => number = timeNow,
	) {
		super({});
	}
	async embedDocuments(texts: string[]): Promise<number[][]> {
		const out: number[][] = [];
		for (let at = 0; at < texts.length; ) {
			while (this.queries.length > 0) await Promise.allSettled(this.queries);
			const part = texts.slice(at, at + this.size);
			const started = this.now();
			out.push(...(await this.inner.embedDocuments(part)));
			at += part.length;
			const each = Math.max(1, (this.now() - started) / part.length);
			this.size = Math.max(
				1,
				Math.min(PACE_MAX, Math.floor(this.paceMs / each)),
			);
		}
		return out;
	}
	embedQuery(text: string): Promise<number[]> {
		const query = this.inner.embedQuery(text);
		this.queries.push(query);
		const done = () => {
			this.queries = this.queries.filter((q) => q !== query);
		};
		query.then(done, done);
		return query;
	}
}

export function ollamaEmbedder(options: {
	model: string;
	address: string;
	headers?: Record<string, string>;
	where?: string | null;
	downloading?: () => number | null;
	fetch?: typeof fetch;
}): OllamaEmbedder {
	const { model, address, headers, where = null, downloading } = options;
	const ollama = new OllamaEmbeddings({
		model,
		baseUrl: address,
		...(headers && Object.keys(headers).length > 0 ? { headers } : {}),
		keepAlive: "10m",
		requestOptions: { numCtx: NUM_CTX },
		maxRetries: 1,
		...(options.fetch ? { fetch: options.fetch } : {}),
	});
	const embeddings = new PacedEmbeddings(ollama);
	let checked: { at: number; ready: EmbedderReady } | null = null;
	async function check(): Promise<EmbedderReady> {
		try {
			const timeout = new Promise<never>((_, reject) => {
				setTimeout(
					() => reject(new Error("Ollama did not answer.")),
					PROBE_TIMEOUT_MS,
				).unref?.();
			});
			const { models } = await Promise.race([ollama.client.list(), timeout]);
			const names = new Set(models.map((m) => m.name));
			if (names.has(model) || names.has(`${model}:latest`)) return "ready";
			return downloading?.() != null ? "downloading" : "no-model";
		} catch {
			return "no-ollama";
		}
	}
	return {
		model,
		embeddings,
		where,
		downloaded: () => downloading?.() ?? null,
		async ready() {
			const now = timeNow();
			if (
				checked &&
				checked.ready !== "downloading" &&
				now - checked.at < PROBE_TTL_MS
			) {
				return checked.ready;
			}
			const ready = await check();
			checked = { at: timeNow(), ready };
			return ready;
		},
	};
}
