import type { SyncedDocuments } from "@nightshift/engine";
import type { DeviceCopies } from "@nightshift/engine/settings";
import { now } from "@nightshift/time";
import type { HostHello } from "./contract";
import type { HomeMembership } from "./devices";
import type { DevicesDeps } from "./devices-runtime";
import { createDeviceExchange, shareAnswerCosts } from "./exchange";
import type { Handover } from "./handover";
import {
	catchUpOnDemand,
	createDeviceLinks,
	type DeviceKeyStore,
	type DeviceLinks,
	type HostLink,
	type HostLinks,
	type SyncedDocument,
	tellClones,
} from "./links";
import type { PeerEngine } from "./wire-peers-engine";
import type { wireSecretCalls } from "./wire-secrets";
import { createWorkServer } from "./work";

type KeptForHost = Handover["hosts"] extends Map<string, infer K> ? K : never;

export function wireLinks(
	deps: Pick<
		DevicesDeps,
		| "documents"
		| "document"
		| "settings"
		| "self"
		| "ownerId"
		| "hostClient"
		| "documentChannel"
		| "internals"
	>,
	engine: PeerEngine,
	at: {
		hostLinks: HostLinks;
		keys: DeviceKeyStore;
		localOnly: boolean;
		machine: string | null;
		copies: DeviceCopies;
		keptFor(hostId: string): KeptForHost;
		secretCalls: ReturnType<typeof wireSecretCalls>;
		membership(): HomeMembership;
	},
): DeviceLinks {
	const { self, ownerId } = deps;
	const { copies, keptFor, secretCalls, machine } = at;
	const caughtUp = new Set<string>();
	return createDeviceLinks({
		links: at.hostLinks,
		keys: at.keys,
		deviceId: self.id,
		localOnly: at.localOnly,
		documents: async (link, hello) => {
			const { hostSpaces } = engine;
			await hostSpaces.update(
				{ id: link.hostId, name: hello.host.name },
				hello.spaces,
				ownerId,
			);
			const kept = new Set(await hostSpaces.ofHost(link.hostId));
			return documentsWithHost(
				{ documents: deps.documents, document: deps.document, copies },
				link,
				hello,
				hello.spaces.filter((space) => kept.has(space.id)).map((s) => s.id),
			);
		},
		revoked: async (link) => {
			await at
				.membership()
				.revoked(link)
				.catch(() => {});
		},
		attach: (hostLink, link) => {
			const { hostId } = hostLink;
			const { applied, served } = keptFor(hostId);
			const stops = [
				createDeviceExchange({
					engine,
					hostId,
					selfId: self.id,
					applied,
				}).attach(link),
				createWorkServer({
					serve: (request, signal) =>
						request.call.kind === "secret"
							? secretCalls(request, { hostId })
							: engine.admission.serve(request, { hostId }, signal),
					served,
					replyDeadlineMs: () =>
						deps.settings.current().offlineWorkMinutes * 60_000,
				}).attach(link),
				link.stream(
					"Telling the Host of this computer's projects",
					tellClones({
						spaces: () => engine.hostSpaces.ofHost(hostId),
						projects: engine.projects,
						deviceName: async () =>
							(await engine.devices.get(self.id))?.name ?? self.name,
						dev: process.env.NIGHTSHIFT_DEV === "true",
						machine: hostLink.role === "home" ? machine : null,
					}),
				),
				link.stream(
					"Sharing the flow history of this computer",
					catchUpOnDemand({
						documents: deps.documents,
						spaces: () => engine.hostSpaces.ofHost(hostId),
						link,
						done: () => caughtUp.has(hostId),
						finished: () => caughtUp.add(hostId),
					}),
				),
				link.stream(
					"Sharing what Night Shift's agents cost",
					shareAnswerCosts({
						spaces: () => engine.hostSpaces.ofHost(hostId),
						costs: engine.answerCosts,
						now,
					}),
				),
				link.stream(
					"Renewing the leases of this computer's runs",
					async (_client, signal) => {
						engine.hostBack().catch((error) => {
							console.warn(
								`The leases were not renewed when the link to ${hostLink.name} came online:`,
								error,
							);
						});
						await new Promise<void>((resolve) => {
							if (signal.aborted) resolve();
							else
								signal.addEventListener("abort", () => resolve(), {
									once: true,
								});
						});
					},
				),
			];
			return () => {
				for (const stop of stops) stop();
			};
		},
		...(deps.hostClient ? { hostClient: deps.hostClient } : {}),
		...(deps.documentChannel ? { documentChannel: deps.documentChannel } : {}),
		...(deps.internals?.links ? { linkOptions: deps.internals.links } : {}),
	});
}

export async function documentsWithHost(
	from: {
		documents: Pick<SyncedDocuments, "ofSpace">;
		document: SyncedDocument;
		copies: Pick<DeviceCopies, "keep">;
	},
	link: Pick<HostLink, "role">,
	hello: Pick<HostHello, "devices">,
	spaceIds: readonly string[],
): Promise<SyncedDocument[]> {
	const synced: SyncedDocument[] = [];
	if (link.role === "home") {
		synced.push({ name: from.document.name, doc: from.document.doc });
		synced.push(...(await from.copies.keep(hello.devices ?? [])));
	}
	for (const spaceId of spaceIds) {
		for (const document of await from.documents.ofSpace(spaceId)) {
			synced.push({ name: document.name, doc: document.doc });
		}
	}
	return synced;
}
