import { HostUnreachableError, OtherVersionError } from "@nightshift/engine";
import type { OtherVersion } from "@nightshift/refusal";
import { now as timeNow } from "@nightshift/time";
import { ORPCError } from "@orpc/client";
import {
	type HostClient,
	type HostHello,
	helloSaidBy,
	hostAnswer,
	hostHelloSchema,
	hostVersionOf,
} from "../contract";
import { type Backoff, backoff, pause } from "./backoff";
import {
	type DocumentChannel,
	hocuspocusChannel,
	type OpenDocumentChannel,
	type SyncedDocument,
} from "./document-channel";
import {
	type CallOptions,
	hostCall,
	NotPairedError,
	refusingHost,
	translated,
} from "./from-host";
import { hostClient } from "./host-client";
import type { HostLink } from "./host-links";
import type { LinkStatus } from "./types";

export type Link = {
	readonly hostId: string;
	state(): LinkState;
	epoch(): string | null;
	client(): HostClient | null;
	stream(
		name: string,
		open: (client: HostClient, signal: AbortSignal) => Promise<void>,
	): () => void;
	call<T>(
		use: (client: HostClient, signal: AbortSignal) => Promise<T>,
		options?: CallOptions,
	): Promise<T>;
	ready(signal?: AbortSignal): Promise<HostClient>;
	check(): void;
	inStep(
		names: readonly string[],
		options?: { timeoutMs?: number; signal?: AbortSignal },
	): Promise<boolean>;
	close(): Promise<void>;
};

export type LinkState = {
	status: LinkStatus;
	address: string | null;
	since: number;
	hostVersion?: OtherVersion;
};

export type HttpsLinkOptions = {
	link: HostLink;
	key: string;
	deviceId?: string;
	documents?(hello: HostHello): Promise<SyncedDocument[]>;
	heartbeatMs?: number;
	firstBackoffMs?: number;
	maxBackoffMs?: number;
	streamBackoff?: { firstMs: number; maxMs: number };
	answerTimeoutMs?: number;
	onAddresses?(addresses: string[]): void;
	onRevoked?(): void;
	onState?(state: LinkState): void;
	clientFor?(address: string): HostClient;
	documentChannel?: OpenDocumentChannel;
	now?: () => number;
};

const IN_STEP_MS = 10_000;
const IN_STEP_POLL_MS = 100;

export async function firstAnswering<T>(
	addresses: readonly string[],
	call: (address: string) => Promise<T>,
): Promise<{ address: string; value: T }> {
	let last: unknown = new Error("The Host has no address.");
	for (const address of addresses) {
		try {
			return { address, value: await call(address) };
		} catch (error) {
			if (
				error instanceof KeyRefusedError ||
				error instanceof OtherVersionError
			) {
				throw error;
			}
			last = error;
		}
	}
	throw last;
}

export class KeyRefusedError extends Error {
	constructor(options?: ErrorOptions) {
		super("The Host refused the key of this computer.", options);
		this.name = "KeyRefusedError";
	}
}

function asksNow(error: unknown): boolean {
	return error instanceof NotPairedError || error instanceof OtherVersionError;
}

export function unreachable(
	state: Pick<LinkState, "hostVersion"> | undefined,
): HostUnreachableError {
	return state?.hostVersion
		? new OtherVersionError(state.hostVersion)
		: new HostUnreachableError();
}

type Stream = {
	name: string;
	open(client: HostClient, signal: AbortSignal): Promise<void>;
	stopped: AbortController;
	waits: Backoff;
	logged: string | null;
};

export function httpsLink(options: HttpsLinkOptions): Link {
	const heartbeatMs = options.heartbeatMs ?? 15_000;
	const firstBackoffMs = options.firstBackoffMs ?? 1_000;
	const maxBackoffMs = options.maxBackoffMs ?? 60_000;
	const streamBackoff = options.streamBackoff ?? {
		firstMs: 2_000,
		maxMs: 60_000,
	};
	const answerTimeoutMs = options.answerTimeoutMs ?? 5_000;
	const now = options.now ?? timeNow;
	const { link, key } = options;
	const clientFor =
		options.clientFor ??
		((address: string) =>
			hostClient(address, {
				key,
				hostId: link.hostId,
				certificate: link.certificate,
			}));

	let addresses = [...link.addresses];
	let state: LinkState = {
		status: "connecting",
		address: null,
		since: now(),
	};
	let wire: HostClient | null = null;
	let epoch: string | null = null;
	let current: HostClient | null = null;
	const openChannel = options.documentChannel ?? hocuspocusChannel;
	let channel: DocumentChannel | null = null;
	let online: AbortController | null = null;
	const stop = new AbortController();
	const streams = new Set<Stream>();
	const waiting = new Set<{
		resolve(client: HostClient): void;
		reject(error: Error): void;
	}>();
	let nudge = new AbortController();
	let asked = false;

	function setState(
		status: LinkStatus,
		address: string | null,
		hostVersion?: OtherVersion,
	) {
		if (
			state.status === status &&
			state.address === address &&
			state.hostVersion === hostVersion
		) {
			return;
		}
		state = {
			status,
			address,
			since: now(),
			...(hostVersion ? { hostVersion } : {}),
		};
		options.onState?.(state);
	}

	function check() {
		asked = true;
		nudge.abort();
	}

	async function wait(ms: number) {
		if (!asked) {
			nudge = new AbortController();
			await pause(ms, AbortSignal.any([stop.signal, nudge.signal]));
		}
		asked = false;
	}

	function learn(hello: HostHello, joinedBy: string) {
		epoch = hello.epoch;
		const next = [...hello.host.addresses];
		if (!next.includes(joinedBy)) next.push(joinedBy);
		for (const address of addresses)
			if (!next.includes(address)) next.push(address);
		if (JSON.stringify(next) === JSON.stringify(addresses)) return;
		addresses = next;
		options.onAddresses?.(next);
	}

	async function syncDocuments(address: string, hello: HostHello) {
		if (!options.documents) return;
		const listed = await options.documents(hello);
		channel ??= openChannel({
			address,
			key,
			certificate: link.certificate,
			closed: check,
		});
		channel.sync(listed);
	}

	function stopDocuments() {
		channel?.close();
		channel = null;
	}

	async function keep(stream: Stream, client: HostClient, period: AbortSignal) {
		const signal = AbortSignal.any([period, stream.stopped.signal]);
		stream.waits.reset();
		while (!signal.aborted) {
			const started = now();
			let failure: unknown = null;
			try {
				await stream.open(client, signal);
			} catch (error) {
				failure = error ?? new Error("The stream failed.");
			}
			if (signal.aborted) return;
			const well = now() - started >= heartbeatMs;
			if (well) {
				stream.waits.reset();
				stream.logged = null;
			}
			if (failure === null) {
				if (well) continue;
			} else {
				if (asksNow(failure)) check();
				const said = String(failure);
				if (stream.logged !== said) {
					stream.logged = said;
					console.error(
						`${stream.name} with ${link.name} stopped, it starts again:`,
						failure,
					);
				}
			}
			await pause(stream.waits.next(), signal);
		}
	}

	function goOnline(client: HostClient) {
		online = new AbortController();
		for (const stream of streams) void keep(stream, client, online.signal);
		for (const waiter of waiting) waiter.resolve(client);
		waiting.clear();
	}

	function goOffline() {
		online?.abort();
		online = null;
	}

	function endWaits(reason: string) {
		for (const waiter of waiting) waiter.reject(new Error(reason));
		waiting.clear();
	}

	async function said(
		ask: (options: { signal: AbortSignal }) => Promise<HostHello>,
	): Promise<HostHello> {
		let answer: unknown;
		try {
			answer = await ask({
				signal: AbortSignal.any([
					stop.signal,
					AbortSignal.timeout(answerTimeoutMs),
				]),
			});
		} catch (error) {
			if (refusingHost(error) === link.hostId) {
				throw new KeyRefusedError({ cause: error });
			}
			const refused =
				error instanceof ORPCError && error.code === "HOST_UNREACHABLE"
					? hostVersionOf(error.data)
					: null;
			throw refused?.hostId === link.hostId
				? new OtherVersionError(refused.host)
				: error;
		}
		const said = helloSaidBy(answer);
		if (said?.hostId !== link.hostId) {
			throw new Error(`Another than ${link.name} answered.`);
		}
		if (said.host) throw new OtherVersionError(said.host);
		return hostAnswer(hostHelloSchema, answer);
	}

	async function answer(address: string): Promise<HostHello> {
		const client = clientFor(address);
		const hello = await said((options) =>
			client.link.hello(undefined, options),
		);
		wire = client;
		current = translated(client);
		return hello;
	}

	function lose() {
		wire = null;
		current = null;
	}

	async function run() {
		const waits = backoff({ firstMs: firstBackoffMs, maxMs: maxBackoffMs });
		while (!stop.signal.aborted) {
			try {
				const { address, value } = await firstAnswering(addresses, answer);
				if (options.deviceId && value.deviceId !== options.deviceId) {
					lose();
					setState("revoked", null);
					const said = `The key for ${link.name} belongs to another Night Shift on this computer. Pair this computer with ${link.name} again.`;
					console.error(said);
					endWaits(said);
					return;
				}
				learn(value, address);
				setState("online", address);
				waits.reset();
				await syncDocuments(address, value);
				goOnline(current as HostClient);
				while (!stop.signal.aborted) {
					await wait(heartbeatMs);
					if (stop.signal.aborted) break;
					const hello = await said((options) =>
						(wire as HostClient).link.heartbeat(undefined, options),
					);
					learn(hello, address);
					await syncDocuments(address, hello);
				}
			} catch (error) {
				lose();
				goOffline();
				stopDocuments();
				if (stop.signal.aborted) break;
				if (error instanceof KeyRefusedError) {
					setState("revoked", null);
					endWaits(`${link.name} no longer knows this computer.`);
					options.onRevoked?.();
					return;
				}
				if (error instanceof OtherVersionError) {
					if (state.hostVersion !== error.host) {
						console.warn(`Not connected to ${link.name}: ${error.message}`);
					}
					setState("outdated", null, error.host);
					await wait(maxBackoffMs);
					continue;
				}
				setState("offline", null);
				await wait(waits.next());
			}
		}
	}

	const running = run().catch((error) => {
		console.error(`The link to ${link.name} stopped:`, error);
	});

	return {
		hostId: link.hostId,
		state: () => state,
		epoch: () => epoch,
		client: () => current,
		stream(name, open) {
			const stream: Stream = {
				name,
				open,
				stopped: new AbortController(),
				waits: backoff(streamBackoff),
				logged: null,
			};
			streams.add(stream);
			if (online && current) void keep(stream, current, online.signal);
			return () => {
				stream.stopped.abort();
				streams.delete(stream);
			};
		},
		async call(use, options) {
			const client = current;
			if (!client) throw unreachable(state);
			try {
				return await hostCall(client, use, options);
			} catch (error) {
				if (asksNow(error)) check();
				throw error;
			}
		},
		ready(signal) {
			if (current && online) return Promise.resolve(current);
			if (stop.signal.aborted || state.status === "revoked") {
				return Promise.reject(new Error(`The link to ${link.name} is closed.`));
			}
			return new Promise((resolve, reject) => {
				const waiter = {
					resolve(client: HostClient) {
						signal?.removeEventListener("abort", aborted);
						resolve(client);
					},
					reject(error: Error) {
						signal?.removeEventListener("abort", aborted);
						reject(error);
					},
				};
				function aborted() {
					waiting.delete(waiter);
					reject(signal?.reason ?? new Error("The wait was stopped."));
				}
				if (signal?.aborted) return aborted();
				signal?.addEventListener("abort", aborted, { once: true });
				waiting.add(waiter);
			});
		},
		check,
		async inStep(names, options = {}) {
			const synced = () =>
				names.length === 0 || channel?.inStep(names) === true;
			if (synced()) return true;
			check();
			const end = now() + (options.timeoutMs ?? IN_STEP_MS);
			const signal = options.signal
				? AbortSignal.any([options.signal, stop.signal])
				: stop.signal;
			while (now() < end && !signal.aborted) {
				await pause(IN_STEP_POLL_MS, signal);
				if (synced()) return true;
			}
			return false;
		},
		async close() {
			stop.abort();
			goOffline();
			stopDocuments();
			lose();
			for (const stream of streams) stream.stopped.abort();
			streams.clear();
			endWaits(`The link to ${link.name} is closed.`);
			await running;
		},
	};
}
