import type { PriceUpdates } from "@nightshift/agents";
import type { Database } from "@nightshift/db";
import type { KeptDevices } from "@nightshift/devices";
import type {
	Knowledge,
	KnowledgeFolderLocks,
	OllamaService,
	SyncedDocuments,
} from "@nightshift/engine";
import type { AgentSetup, DeciderSetup } from "@nightshift/engine/agents";
import type { CloneTracker, ProjectCopies } from "@nightshift/engine/projects";
import type { InAppChannel, Notifications } from "@nightshift/notifications";
import type { Telemetry } from "@nightshift/telemetry";

import type { KeepAwake } from "../keep-awake";
import type { KeptSync } from "../sync";
import type { HeldLease } from "./lease";

export type HotRegistry = KeptDevices &
	KeptSync & {
		nightshiftDatabases?: Map<string, Database>;
		nightshiftLease?: HeldLease;
		nightshiftDocuments?: SyncedDocuments;
		nightshiftInApp?: InAppChannel;
		nightshiftNotifications?: Notifications;
		nightshiftKeepAwake?: KeepAwake;
		nightshiftRunLearnings?: { stop: () => void };
		nightshiftTelemetry?: Telemetry;
		nightshiftScheduler?: AbortController;
		nightshiftCloneTracker?: CloneTracker;
		nightshiftKnowledge?: Knowledge;
		nightshiftKnowledgeFolderLocks?: KnowledgeFolderLocks;
		nightshiftOllama?: OllamaService;
		nightshiftProjectCopies?: ProjectCopies;
		nightshiftAgentSetup?: AgentSetup;
		nightshiftDeciderSetup?: DeciderSetup;
		nightshiftPrices?: PriceUpdates;
		nightshiftFacts?: Timer;
		nightshiftStop?: () => Promise<void>;
		nightshiftStopNow?: () => void;
		nightshiftStopping?: Promise<void>;
		nightshiftDaemonStart?: Promise<void>;
	};

export function oneStartAtATime<T>(
	registry: Pick<HotRegistry, "nightshiftDaemonStart">,
	start: () => Promise<T>,
): Promise<T> {
	const before = registry.nightshiftDaemonStart ?? Promise.resolve();
	const next = before.then(start);
	registry.nightshiftDaemonStart = next.then(
		() => {},
		() => {},
	);
	return next;
}

export const hot = globalThis as HotRegistry;

type Value<R, K extends keyof R> = NonNullable<R[K]>;

export type HotSlots<R extends object> = {
	keep<K extends keyof R>(
		name: K,
		make: () => Value<R, K> | Promise<Value<R, K>>,
		close?: (value: Value<R, K>) => unknown,
	): Promise<Value<R, K>>;
	replace<K extends keyof R>(
		name: K,
		make: (signal: AbortSignal) => Value<R, K> | Promise<Value<R, K>>,
		stop: (value: Value<R, K>) => unknown,
	): Promise<Value<R, K>>;
	handOver<K extends keyof R>(
		name: K,
		release: (value: Value<R, K>) => unknown,
	): void;
	stop(): Promise<void>;
};

const MAKING = Symbol.for("nightshiftMaking");

type Making = { ended: Promise<void>; abort(): void };

export function hotSlots<R extends object>(store: R): HotSlots<R> {
	type Ending = { name: keyof R; end: (value: never) => unknown };
	const kept: Ending[] = [];
	const replaced: Ending[] = [];
	const handedOver: Ending[] = [];
	const slots = store as Record<keyof R, unknown>;
	const holder = store as { [MAKING]?: Map<keyof R, Making> };
	if (!holder[MAKING]) {
		Object.defineProperty(holder, MAKING, { value: new Map() });
	}
	const making = holder[MAKING] as Map<keyof R, Making>;
	const asked = new AbortController();
	const mine = new Set<Promise<void>>();

	const end = (endings: readonly Ending[]) =>
		Promise.all(
			endings.map(async ({ name, end }) => {
				const value = slots[name];
				slots[name] = undefined;
				if (value === undefined || value === null) return;
				try {
					await end(value as never);
				} catch (error) {
					console.error(`${String(name)} did not stop cleanly:`, error);
				}
			}),
		);

	return {
		async keep(name, make, close) {
			if (close) kept.push({ name, end: close });
			slots[name] ??= await make();
			return slots[name] as Value<R, typeof name>;
		},
		replace(name, make, stop) {
			replaced.push({ name, end: stop });
			const earlier = making.get(name);
			earlier?.abort();
			const own = new AbortController();
			let ended = () => {};
			const entry: Making = {
				ended: new Promise<void>((resolve) => {
					ended = resolve;
				}),
				abort: () => own.abort(),
			};
			making.set(name, entry);
			mine.add(entry.ended);
			return (async () => {
				try {
					await earlier?.ended;
					const before = slots[name] as Value<R, typeof name> | undefined;
					slots[name] = undefined;
					if (before !== undefined && before !== null) await stop(before);
					const value = await make(AbortSignal.any([asked.signal, own.signal]));
					slots[name] = value;
					return value;
				} finally {
					mine.delete(entry.ended);
					if (making.get(name) === entry) making.delete(name);
					ended();
				}
			})();
		},
		handOver(name, release) {
			handedOver.push({ name, end: release });
		},
		async stop() {
			asked.abort();
			await Promise.all(mine);
			await end(replaced);
			await Promise.all([end(kept), end(handedOver)]);
		},
	};
}
