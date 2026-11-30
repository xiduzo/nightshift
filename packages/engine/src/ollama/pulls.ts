import { messageOf } from "@nightshift/refusal";
import type { Ollama } from "ollama";

export type OllamaPull = {
	model: string;
	percent: number;
	error: string | null;
	running: boolean;
};

export function createOllamaPulls(options: {
	client: () => Promise<Ollama>;
	onDone?: (model: string) => void;
	log?: (line: string) => void;
}) {
	const { client, onDone, log = (line) => console.info(line) } = options;
	const pulls = new Map<string, OllamaPull>();
	const running = new Map<string, Promise<void>>();
	let stopped = false;
	const aborts = new Map<string, () => void>();
	const cancelled = new Set<string>();

	async function run(model: string): Promise<void> {
		const pull: OllamaPull = { model, percent: 0, error: null, running: true };
		pulls.set(model, pull);
		const layers = new Map<string, { total: number; completed: number }>();
		try {
			const ollama = await client();
			const stream = await ollama.pull({ model, stream: true });
			aborts.set(model, () => stream.abort());
			if (cancelled.has(model)) stream.abort();
			try {
				for await (const part of stream) {
					if (cancelled.has(model)) throw new Error("The download stopped.");
					if (part.digest && part.total > 0) {
						layers.set(part.digest, {
							total: part.total,
							completed: part.completed ?? 0,
						});
						let total = 0;
						let completed = 0;
						for (const layer of layers.values()) {
							total += layer.total;
							completed += layer.completed;
						}
						pull.percent = Math.max(
							pull.percent,
							Math.min(99, Math.floor((completed / Math.max(total, 1)) * 100)),
						);
					}
					if (part.status === "success") pull.percent = 100;
				}
			} finally {
				aborts.delete(model);
			}
			if (pull.percent < 100) throw new Error("The download ended early.");
			log(`[ollama] ${model} is downloaded.`);
			onDone?.(model);
		} catch (error) {
			const message = messageOf(error);
			const quiet = stopped || cancelled.has(model);
			pull.error = quiet ? null : message;
			if (!quiet) log(`[ollama] ${model} did not download: ${message}`);
		} finally {
			cancelled.delete(model);
			pull.running = false;
		}
	}

	return {
		pull(model: string): void {
			if (stopped || running.has(model)) return;
			running.set(
				model,
				run(model).finally(() => running.delete(model)),
			);
		},
		of(model: string): OllamaPull | null {
			return pulls.get(model) ?? null;
		},
		percent(model: string): number | null {
			const pull = pulls.get(model);
			return pull?.running ? pull.percent : null;
		},
		async cancel(model: string): Promise<void> {
			const download = running.get(model);
			if (!download) return;
			cancelled.add(model);
			aborts.get(model)?.();
			await download.catch(() => {});
		},
		async stop(): Promise<void> {
			stopped = true;
			for (const abort of aborts.values()) abort();
			await Promise.allSettled(running.values());
		},
	};
}
