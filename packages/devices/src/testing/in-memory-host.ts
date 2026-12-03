import type { DeviceKeyAccess } from "@nightshift/auth";
import { PROTOCOL_VERSION, Refusal } from "@nightshift/refusal";
import { createRouterClient, ORPCError } from "@orpc/server";
import type { HostClient, HostHello } from "../contract";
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
			interceptors: [
				async ({ next, input, signal: asked, ...options }) => {
					const gone = reachable();
					const signal = AbortSignal.any(asked ? [asked, gone] : [gone]);
					const answer = next({
						...options,
						input: structuredClone(input),
						signal,
					}).then((value) =>
						isStream(value)
							? relayed(value, signal, gone)
							: structuredClone(value),
					);
					return Promise.race([answer, rejectOn(gone)]);
				},
			],
		});
		return plainClient(router);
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

function plainClient(router: HostClient): HostClient {
	const { link, pairing, sync, leases, archive } = router;
	const { secrets, projectSecrets, spaceSecrets, devices } = router;
	return {
		link: {
			hello: link.hello,
			heartbeat: link.heartbeat,
			phones: link.phones,
			removePhone: link.removePhone,
			leave: link.leave,
		},
		pairing: { start: pairing.start, redeem: pairing.redeem },
		sync: {
			stream: sync.stream,
			push: sync.push,
			command: sync.command,
			commandDone: sync.commandDone,
			commands: sync.commands,
			pending: sync.pending,
			startRun: sync.startRun,
			heldStarts: sync.heldStarts,
			startHeldNow: sync.startHeldNow,
			cancelHeld: sync.cancelHeld,
			startTest: sync.startTest,
			devices: sync.devices,
			offer: sync.offer,
			withdrawOffer: sync.withdrawOffer,
			addProject: sync.addProject,
			addWithoutFolder: sync.addWithoutFolder,
			addClone: sync.addClone,
			setClones: sync.setClones,
			mergePersonal: sync.mergePersonal,
			answerCosts: sync.answerCosts,
		},
		leases: {
			take: leases.take,
			renew: leases.renew,
			release: leases.release,
		},
		archive: {
			put: archive.put,
			get: archive.get,
			knowledgePut: archive.knowledgePut,
			knowledgeGet: archive.knowledgeGet,
			follow: archive.follow,
			tail: archive.tail,
		},
		secrets: {
			list: secrets.list,
			values: secrets.values,
			set: secrets.set,
			remove: secrets.remove,
			moveOnDevice: secrets.moveOnDevice,
		},
		projectSecrets: {
			list: projectSecrets.list,
			values: projectSecrets.values,
			set: projectSecrets.set,
			remove: projectSecrets.remove,
			take: projectSecrets.take,
		},
		spaceSecrets: {
			list: spaceSecrets.list,
			set: spaceSecrets.set,
			remove: spaceSecrets.remove,
			take: spaceSecrets.take,
		},
		devices: {
			work: devices.work,
			call: devices.call,
			stop: devices.stop,
			reachable: devices.reachable,
			workReply: devices.workReply,
		},
	};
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
