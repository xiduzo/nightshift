import { hostVersionWords } from "@nightshift/refusal";
import type { HostClient, HostHello } from "../contract";
import { DEV_STAYS_LOCAL, isLocalHost } from "./dev-link";
import type { OpenDocumentChannel, SyncedDocument } from "./document-channel";
import {
	type DeviceKeyStore,
	type HostLink,
	type HostLinks,
	isHomeHost,
} from "./host-links";
import { type HttpsLinkOptions, httpsLink, type Link } from "./link";
import type { LinkedHost } from "./types";

export type DeviceLinks = {
	start(): Promise<void>;
	add(link: HostLink, key?: string): Promise<void>;
	hosts(): Promise<LinkedHost[]>;
	get(hostId: string): Link | undefined;
	close(): Promise<void>;
};

export type LinkOptions = Pick<
	HttpsLinkOptions,
	| "heartbeatMs"
	| "firstBackoffMs"
	| "maxBackoffMs"
	| "answerTimeoutMs"
	| "streamBackoff"
>;

export function createDeviceLinks(deps: {
	links: HostLinks;
	keys: DeviceKeyStore;
	deviceId?: string;
	documents?(link: HostLink, hello: HostHello): Promise<SyncedDocument[]>;
	revoked?(link: HostLink): Promise<void>;
	localOnly?: boolean;
	attach?(hostLink: HostLink, link: Link): () => void;
	hostClient?(address: string): HostClient;
	documentChannel?: OpenDocumentChannel;
	linkOptions?: LinkOptions;
}): DeviceLinks {
	const running = new Map<string, Link>();
	const detach = new Map<string, () => void>();

	async function stop(hostId: string) {
		detach.get(hostId)?.();
		detach.delete(hostId);
		await running.get(hostId)?.close();
		running.delete(hostId);
	}

	async function lostAccess(link: HostLink) {
		try {
			await deps.links.revoked(link.hostId);
		} catch (error) {
			console.error(`The link to ${link.name} was not marked:`, error);
			return;
		}
		const steps = await Promise.allSettled([
			deps.revoked?.(link),
			deps.keys.delete(link.hostId),
		]);
		for (const step of steps) {
			if (step.status === "rejected") {
				console.error(
					`Not everything of ${link.name} went from this computer:`,
					step.reason,
				);
			}
		}
	}

	async function add(link: HostLink, key?: string) {
		await stop(link.hostId);
		if (link.revokedAt) return;
		if (deps.localOnly && !isLocalHost(link.addresses)) {
			console.warn(`Not connecting to ${link.name}: ${DEV_STAYS_LOCAL}`);
			return;
		}
		const secret = key ?? (await deps.keys.get(link.hostId));
		if (!secret) {
			console.error(
				`This computer has no key for ${link.name}. Pair with it again.`,
			);
			return;
		}
		const started = httpsLink({
			...deps.linkOptions,
			...(deps.deviceId ? { deviceId: deps.deviceId } : {}),
			...(deps.hostClient ? { clientFor: deps.hostClient } : {}),
			...(deps.documentChannel
				? { documentChannel: deps.documentChannel }
				: {}),
			link,
			key: secret,
			...(deps.documents
				? {
						documents: (hello: HostHello) =>
							deps.documents?.(link, hello) ?? Promise.resolve([]),
					}
				: {}),
			onAddresses: (addresses) => {
				deps.links.setAddresses(link.hostId, addresses).catch(() => {});
			},
			onRevoked: () => {
				void lostAccess(link);
			},
		});
		running.set(link.hostId, started);
		const attached = deps.attach?.(link, started);
		if (attached) detach.set(link.hostId, attached);
	}

	return {
		async start() {
			for (const link of await deps.links.list()) await add(link);
		},
		add,
		async hosts() {
			return (await deps.links.list()).map((link) => {
				const state = running.get(link.hostId)?.state();
				return {
					hostId: link.hostId,
					name: link.name,
					role: link.role,
					homeHost: isHomeHost(link),
					addresses: link.addresses,
					address: state?.address ?? null,
					status: link.revokedAt ? "revoked" : (state?.status ?? "offline"),
					since: state?.since ?? link.revokedAt ?? link.createdAt,
					fingerprint: link.fingerprint,
					update:
						!link.revokedAt && state?.hostVersion
							? hostVersionWords(state.hostVersion)
							: null,
				};
			});
		},
		get: (hostId) => running.get(hostId),
		async close() {
			await Promise.all([...running.keys()].map(stop));
		},
	};
}
