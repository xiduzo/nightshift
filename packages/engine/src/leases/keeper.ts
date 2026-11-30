import type { Database } from "@nightshift/db";
import { DEFAULT_LEASE_TTL_MINUTES } from "@nightshift/flows";
import {
	HostUnreachableError,
	type LeaseAnswer,
	type LeaseHost,
} from "../contract";
import { spaceOfRun } from "../log";
import type { LeaseStore } from "./store";

const RENEW_EVERY_MINUTES = 1;

export type LeaseRun = { id: string; spaceId: string; title: string };

export function createLeaseKeeper(deps: {
	db: Database;
	store: LeaseStore;
	hostedElsewhere(spaceId: string): Promise<boolean>;
	relay?: LeaseHost;
	walkerId(): Promise<string>;
	minuteMs: number;
	onFreed?(): void;
	onLost?(runId: string, names: readonly string[]): void | Promise<void>;
}) {
	const { store } = deps;
	const holding = new Map<string, { spaceId: string; names: Set<string> }>();

	async function keeperOf(spaceId: string): Promise<{
		host: LeaseHost | null;
		here: boolean;
	}> {
		if (!(await deps.hostedElsewhere(spaceId))) {
			return { host: store, here: true };
		}
		return { host: deps.relay ?? null, here: false };
	}

	async function atKeeper<T>(
		spaceId: string,
		call: (host: LeaseHost) => Promise<T>,
	): Promise<{ value: T; here: boolean } | null> {
		const { host, here } = await keeperOf(spaceId);
		if (!host) return null;
		try {
			return { value: await call(host), here };
		} catch (error) {
			if (error instanceof HostUnreachableError) return null;
			throw error;
		}
	}

	function remember(runId: string, spaceId: string, names: string[]): void {
		const known = holding.get(runId);
		if (known) for (const name of names) known.names.add(name);
		else holding.set(runId, { spaceId, names: new Set(names) });
	}

	function forget(runId: string, names?: readonly string[]): void {
		const known = holding.get(runId);
		if (!known) return;
		if (names === undefined) {
			holding.delete(runId);
			return;
		}
		for (const name of names) known.names.delete(name);
		if (known.names.size === 0) holding.delete(runId);
	}

	async function release(
		runId: string,
		names?: readonly string[],
	): Promise<void> {
		const spaceId =
			holding.get(runId)?.spaceId ?? (await spaceOfRun(deps.db, runId));
		forget(runId, names);
		if (spaceId === null) return;
		const released = await atKeeper(spaceId, (host) =>
			host.release({ spaceId, runId, ...(names ? { names } : {}) }),
		);
		if (released?.here) deps.onFreed?.();
	}

	async function renewAll(): Promise<void> {
		for (const [runId, { spaceId, names }] of [...holding]) {
			try {
				const renewed = await atKeeper(spaceId, (host) =>
					host.renew({ spaceId, runId, names: [...names] }),
				);
				const held = holding.get(runId)?.names;
				const lost = (renewed?.value ?? []).filter((name) => held?.has(name));
				if (lost.length === 0) continue;
				forget(runId, lost);
				await deps.onLost?.(runId, lost);
			} catch (error) {
				console.warn(
					`[engine] could not renew the leases of run ${runId}`,
					error,
				);
			}
		}
	}

	return {
		async take(
			run: LeaseRun,
			input: { name: string; ttlMinutes?: number },
		): Promise<LeaseAnswer> {
			const ttlMinutes = input.ttlMinutes ?? DEFAULT_LEASE_TTL_MINUTES;
			const answer = await atKeeper(run.spaceId, async (host) =>
				host.take({
					spaceId: run.spaceId,
					name: input.name,
					runId: run.id,
					runTitle: run.title,
					walkerId: await deps.walkerId(),
					ttlMs: ttlMinutes * deps.minuteMs,
				}),
			);
			if (!answer) return { kind: "unreachable" };
			if (answer.value.kind === "held") {
				remember(run.id, run.spaceId, [input.name]);
			}
			return answer.value;
		},

		release,

		track(runId: string, spaceId: string, names: readonly string[]): void {
			if (names.length > 0) remember(runId, spaceId, [...names]);
		},

		renewAll,

		start(signal: AbortSignal): void {
			const timer = setInterval(
				() => void renewAll(),
				RENEW_EVERY_MINUTES * deps.minuteMs,
			);
			timer.unref?.();
			signal.addEventListener("abort", () => clearInterval(timer), {
				once: true,
			});
		},
	};
}

export type LeaseKeeper = ReturnType<typeof createLeaseKeeper>;
