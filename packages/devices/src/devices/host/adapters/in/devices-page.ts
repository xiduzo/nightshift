import { HostUnreachableError } from "@nightshift/engine";
import type {
	DeviceCopies,
	DeviceCopy,
	SettingsStore,
} from "@nightshift/engine/settings";
import { deviceVersionWords, type OtherVersion } from "@nightshift/refusal";
import { now as timeNow } from "@nightshift/time";
import type { HostClient, PhoneView } from "../../../../contract";
import {
	type DeviceKeyStore,
	type DeviceLinks,
	type HostLinks,
	type HostSpaces,
	type JoinDeps,
	joinHost,
} from "../../../../links";
import { type Reach, reachFor } from "../../../../reach";
import type {
	PersonalSecretsHost,
	ProjectSecretsHost,
	SecretMoves,
	SecretMovesHost,
} from "../../../../secrets";
import type { HomeMembership } from "../../../membership";
import type { PairedDevice } from "../../../registry";
import type { Devices, DevicesOverview, OtherDeviceView } from "./page-types";

type HostOnPage = {
	registry: { list(ownerId: string): Promise<PairedDevice[]> };
	startPairing: Devices["startPairing"];
	redeemPairing: Devices["redeemPairing"];
	review: Devices["review"];
	approve: Devices["approve"];
	deny: Devices["deny"];
	revoke: Devices["revoke"];
	forget: Devices["forget"];
	admit: Devices["admit"];
	versionOf(deviceId: string): OtherVersion | null;
	hello: Devices["hello"];
};

const PHONES_FOR_MS = 30_000;

export function createDevices(deps: {
	host: HostOnPage;
	links: DeviceLinks;
	hostLinks: HostLinks;
	hostSpaces: Pick<HostSpaces, "listed" | "hostOf">;
	keys: DeviceKeyStore;
	identity?: JoinDeps["identity"];
	localOnly?: boolean;
	settings: SettingsStore;
	self: { id: string; name: string; platform: string };
	reach: Reach;
	fingerprint: string | null;
	copies: Pick<DeviceCopies, "list">;
	keptDocument(deviceId: string): Promise<DeviceCopy | null>;
	membership: Pick<
		HomeMembership,
		"pending" | "preview" | "merge" | "beforeJoin" | "joined" | "leave"
	>;
	personalSecrets: PersonalSecretsHost;
	projectSecrets: ProjectSecretsHost;
	secretMoves: SecretMovesHost;
	moves: SecretMoves;
	now?: () => number;
}): Devices {
	const { host } = deps;
	const now = deps.now ?? timeNow;
	const phones = new Map<string, { at: number; list: Promise<PhoneView[]> }>();
	async function onHost<T>(
		hostId: string,
		use: (client: HostClient) => Promise<T>,
	): Promise<T> {
		const link = deps.links.get(hostId);
		if (!link) throw new HostUnreachableError();
		return link.call(use);
	}
	return {
		async overview({ personId, owner }): Promise<DevicesOverview> {
			const settings = deps.settings.current();
			return {
				thisComputer: owner
					? {
							...deps.self,
							keyStore: deps.keys.kind,
							host: {
								enabled: settings.host,
								addresses: settings.hostAddresses,
								reachable: deps.reach,
								restartNeeded: reachFor(settings) !== deps.reach,
								fingerprint: deps.fingerprint,
							},
							hosts: await Promise.all(
								(await deps.links.hosts()).map(async (linked) => ({
									...linked,
									spaces: await deps.hostSpaces.listed(linked.hostId),
								})),
							),
						}
					: null,
				devices: (await host.registry.list(personId)).map((device) => {
					const version = host.versionOf(device.id);
					return {
						...device,
						update: version ? deviceVersionWords(version) : null,
					};
				}),
			};
		},
		startPairing: (input) => host.startPairing(input),
		redeemPairing: (input) => host.redeemPairing(input),
		review: (headers, code, personId) => host.review(headers, code, personId),
		approve: (headers, code) => host.approve(headers, code),
		deny: (headers, code) => host.deny(headers, code),
		revoke: (personId, deviceId) => host.revoke(personId, deviceId),
		forget: (personId, deviceId) => host.forget(personId, deviceId),
		admit: (key, need, version, askedHost) =>
			host.admit(key, need, version, askedHost),
		hello: (key) => host.hello(key),
		personalSecrets: deps.personalSecrets,
		projectSecrets: deps.projectSecrets,
		secretMoves: deps.secretMoves,
		moveSecretOn: (deviceId, name, move) =>
			deps.moves.move(deviceId, name, move),
		async others(ownerId) {
			const view = (
				copy: DeviceCopy,
				name: string,
				online: boolean | null,
			): OtherDeviceView => {
				const { deviceId, name: _reported, ...rest } = copy;
				return { ...rest, id: deviceId, name, online };
			};
			const listed: OtherDeviceView[] = [];
			const seen = new Set([deps.self.id]);
			for (const paired of await host.registry.list(ownerId)) {
				if (paired.revokedAt !== null || paired.homeHost === null) continue;
				const kept = await deps.keptDocument(paired.id);
				if (!kept) continue;
				seen.add(paired.id);
				listed.push(view(kept, paired.name, paired.online));
			}
			for (const copy of await deps.copies.list()) {
				if (seen.has(copy.deviceId)) continue;
				listed.push(view(copy, copy.name ?? "Device", null));
			}
			return listed.sort(
				(a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
			);
		},
		hostOf: (spaceId) => deps.hostSpaces.hostOf(spaceId),
		phonesAt(hostId) {
			const known = phones.get(hostId);
			if (known && now() - known.at < PHONES_FOR_MS) return known.list;
			const list = onHost(hostId, (client) => client.link.phones());
			phones.set(hostId, { at: now(), list });
			list.catch(() => {
				if (phones.get(hostId)?.list === list) phones.delete(hostId);
			});
			return list;
		},
		async removePhoneAt(hostId, phoneId) {
			try {
				return await onHost(hostId, (client) =>
					client.link.removePhone({ id: phoneId }),
				);
			} finally {
				phones.delete(hostId);
			}
		},
		async *join(input, signal) {
			for await (const step of joinHost(
				{
					self: deps.self,
					links: deps.hostLinks,
					keys: deps.keys,
					started: async (link, key) => {
						await deps.membership.beforeJoin();
						await deps.links.add(link, key);
					},
					...(deps.identity ? { identity: deps.identity } : {}),
					...(deps.localOnly ? { localOnly: true } : {}),
				},
				input,
				signal,
			)) {
				yield step;
				if (step.kind === "joined" && step.role === "home" && !step.restart) {
					yield* deps.membership.joined(step.hostId, signal);
				}
			}
		},
		mergePending: () => deps.membership.pending(),
		mergePreview: (input) => deps.membership.preview(input),
		merge: (input) => deps.membership.merge(input),
		leave: () => deps.membership.leave(),
	};
}
