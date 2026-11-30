import type { DeviceKeyAccess } from "@nightshift/auth";
import { PROTOCOL_VERSION, Refusal } from "@nightshift/refusal";
import { createRouterClient, ORPCError } from "@orpc/server";
import { type HostClient, type HostHello, hostContract } from "../contract";
import {
	type Devices,
	type HostPeerContext,
	hostRouter,
	type ServedDocuments,
} from "../devices/host";
import type { HostExchange } from "../exchange";
import type { OpenDocumentChannel } from "../links";
import type {
	PersonalSecretsHost,
	ProjectSecretsHost,
	SecretMovesHost,
} from "../secrets";
import { admitEvery } from "./caller";
import { memoryDocuments } from "./memory-documents";

export type MemoryHost = {
	client(key: KeyOf): HostClient;
	clientFor(key: KeyOf): (address: string) => HostClient;
	documentChannel: OpenDocumentChannel;
	down(): void;
	up(): void;
};

type KeyOf = DeviceKeyAccess | (() => DeviceKeyAccess | null);

type CallOptions = { signal?: AbortSignal };

type Procedure = (input: unknown, options?: CallOptions) => Promise<unknown>;

export function inMemoryHost(deps: {
	exchange: HostExchange;
	admit?: Devices["admit"];
	askedHost?(): string | null;
	deviceVersion?(): number;
	hello(key: DeviceKeyAccess): Promise<HostHello>;
	revoke?(personId: string, deviceId: string): Promise<void>;
	documents?: ServedDocuments;
	personalSecrets?: PersonalSecretsHost;
	projectSecrets?: ProjectSecretsHost;
	secretMoves?: SecretMovesHost;
}): MemoryHost {
	let network = new AbortController();
	const watchers = new Set<() => void>();
	const documentChannel = deps.documents
		? memoryDocuments(deps.documents, {
				up: () => !network.signal.aborted,
				watch(changed) {
					watchers.add(changed);
					return () => watchers.delete(changed);
				},
			})
		: () => {
				throw new Error("This Host in memory serves no documents.");
			};

	function reachable(): AbortSignal {
		if (network.signal.aborted) throw lost();
		return network.signal;
	}

	function client(keyOf: KeyOf): HostClient {
		const read = typeof keyOf === "function" ? keyOf : () => keyOf;
		const router = createRouterClient(hostRouter, {
			context: (): HostPeerContext => ({
				deviceKey: read(),
				deviceVersion: deps.deviceVersion?.() ?? PROTOCOL_VERSION,
				askedHost: deps.askedHost?.() ?? null,
				exchange: deps.exchange,
				devices: {
					admit: deps.admit ?? admitEvery(),
					hello: deps.hello,
					startPairing: notServed,
					redeemPairing: notServed,
					revoke: deps.revoke ?? notServed,
					personalSecrets: deps.personalSecrets ?? {
						list: notServed,
						values: notServed,
						set: notServed,
						remove: notServed,
					},
					projectSecrets: deps.projectSecrets ?? {
						list: notServed,
						values: notServed,
						set: notServed,
						remove: notServed,
						take: notServed,
						space: {
							list: notServed,
							set: notServed,
							remove: notServed,
							take: notServed,
						},
					},
					secretMoves: deps.secretMoves ?? { move: notServed },
				},
				phones: {
					list: async () => [],
					remove: async () => {
						throw new Refusal("not-found", "This Host keeps no phones.");
					},
				},
			}),
		});

		function overNetwork(procedure: Procedure): Procedure {
			return async (input, options) => {
				const gone = reachable();
				const signal = AbortSignal.any(
					options?.signal ? [options.signal, gone] : [gone],
				);
				const answer = procedure(structuredClone(input), { signal }).then(
					(value) =>
						isStream(value)
							? relayed(value, signal, gone)
							: structuredClone(value),
				);
				return Promise.race([answer, rejectOn(gone)]);
			};
		}

		const groups = router as unknown as Record<
			string,
			Record<string, Procedure>
		>;
		return Object.fromEntries(
			Object.entries(hostContract).map(([group, procedures]) => [
				group,
				Object.fromEntries(
					Object.keys(procedures).map((name) => {
						const procedure = groups[group]?.[name] as Procedure;
						return [name, overNetwork(procedure)];
					}),
				),
			]),
		) as unknown as HostClient;
	}

	return {
		client,
		clientFor: (key) => () => client(key),
		documentChannel,
		down() {
			if (network.signal.aborted) return;
			network.abort();
			for (const changed of watchers) changed();
		},
		up() {
			if (!network.signal.aborted) return;
			network = new AbortController();
			for (const changed of watchers) changed();
		},
	};
}

export function inMemoryHostClient(
	exchange: HostExchange,
	key: KeyOf,
	hello: (key: DeviceKeyAccess) => Promise<HostHello> = () =>
		Promise.reject(new Error("This Host does not say hello in this test.")),
): HostClient {
	return inMemoryHost({ exchange, hello }).client(key);
}

async function notServed(): Promise<never> {
	throw new Error("This is not served in memory.");
}

function isStream(value: unknown): value is AsyncIterable<unknown> {
	return (
		typeof value === "object" && value !== null && Symbol.asyncIterator in value
	);
}

function lost(): TypeError {
	return new TypeError("The network connection was lost.");
}

function rejectOn(gone: AbortSignal): Promise<never> {
	return new Promise((_, reject) => {
		if (gone.aborted) return reject(lost());
		gone.addEventListener("abort", () => reject(lost()), { once: true });
	});
}

async function* relayed<T>(
	source: AsyncIterable<T>,
	signal: AbortSignal,
	gone: AbortSignal,
): AsyncGenerator<T> {
	const iterator = source[Symbol.asyncIterator]();
	const stopped = new Promise<null>((resolve) => {
		if (signal.aborted) return resolve(null);
		signal.addEventListener("abort", () => resolve(null), { once: true });
	});
	try {
		while (true) {
			const next = await Promise.race([iterator.next(), stopped]).catch(
				(error: unknown) => {
					if (gone.aborted) throw lost();
					if (error instanceof ORPCError || !(error instanceof Error)) {
						throw error;
					}
					throw new ORPCError("INTERNAL_SERVER_ERROR", { cause: error });
				},
			);
			if (gone.aborted) throw lost();
			if (next === null || next.done) return;
			yield structuredClone(next.value);
		}
	} finally {
		void iterator.return?.()?.catch(() => {});
	}
}
