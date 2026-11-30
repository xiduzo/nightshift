import { messageOf } from "@nightshift/refusal";

export type TakeOvers = {
	look(): void;
	arrived(runId: string): Promise<boolean>;
	close(): void;
};

export function createTakeOvers(deps: {
	ready: Promise<void>;
	arriving(): Promise<string[]>;
	takeOver(runId: string): Promise<void>;
	firstRetryMs?: number;
	maxRetryMs?: number;
}): TakeOvers {
	const firstMs = deps.firstRetryMs ?? 2_000;
	const maxMs = deps.maxRetryMs ?? 5 * 60_000;
	let closed = false;
	const running = new Map<string, Promise<void>>();
	const failed = new Map<string, { waitMs: number; said: string }>();
	let retry: ReturnType<typeof setTimeout> | null = null;

	function take(runId: string): Promise<void> {
		const known = running.get(runId);
		if (known) return known;
		const attempt = deps
			.takeOver(runId)
			.then(
				() => {
					failed.delete(runId);
				},
				(error) => {
					const said = messageOf(error);
					const before = failed.get(runId);
					if (before?.said !== said) {
						console.error(
							`[devices] run ${runId} moved here but was not taken over yet, it is tried again:`,
							error,
						);
					}
					const waitMs = before ? Math.min(before.waitMs * 2, maxMs) : firstMs;
					failed.set(runId, { waitMs, said });
					later(waitMs);
				},
			)
			.finally(() => running.delete(runId));
		running.set(runId, attempt);
		return attempt;
	}

	function later(ms: number) {
		if (closed) return;
		if (retry) clearTimeout(retry);
		const waits = [...failed.values()].map((f) => f.waitMs);
		retry = setTimeout(
			() => {
				retry = null;
				look();
			},
			Math.min(ms, ...waits),
		);
		retry.unref?.();
	}

	async function arrivingNow(): Promise<string[]> {
		try {
			return await deps.arriving();
		} catch (error) {
			console.error("[devices] the runs that moved here were not read:", error);
			later(firstMs);
			return [];
		}
	}

	function look(): void {
		if (closed) return;
		void deps.ready
			.then(async () => {
				for (const runId of await arrivingNow()) {
					if (closed) return;
					void take(runId);
				}
			})
			.catch(() => {});
	}

	look();

	return {
		look,
		async arrived(runId) {
			await deps.ready;
			if (!(await deps.arriving()).includes(runId)) return true;
			await take(runId);
			return !(await deps.arriving()).includes(runId);
		},
		close() {
			closed = true;
			if (retry) clearTimeout(retry);
			retry = null;
		},
	};
}
