import type { OfferCaps } from "../../../contract";
import type { Memberships, Registry, SpaceOffers, SpaceReads } from "./ports";

export type SpaceDeviceView = {
	id: string;
	name: string;
	online: boolean | null;
	thisDevice: boolean;
	mine: boolean;
	owner: string | null;
	platform: string | null;
	lastSeenAt: number | null;
	clones: { projectId: string; projectName: string }[];
	offers: (OfferCaps & { profile: string; profileName: string })[];
};

export type ListSpaceDevicesPorts = {
	spaceOffers: Pick<SpaceOffers, "list">;
	spaceReads: Pick<SpaceReads, "listProjects" | "memberName">;
	memberships: Pick<Memberships, "personInSpace" | "personNames">;
	registry: Pick<Registry, "get">;
	self: { id: string };
	ownerId: string;
};

export const listSpaceDevices =
	(ports: ListSpaceDevicesPorts) =>
	async (spaceId: string, personId: string): Promise<SpaceDeviceView[]> => {
		const projects = await ports.spaceReads.listProjects(spaceId);
		const offers = await ports.spaceOffers.list(spaceId);
		const owner = await ports.memberships.personInSpace(spaceId, ports.ownerId);
		const me = personId === ports.ownerId ? owner : personId;
		const devices = new Map<string, SpaceDeviceView>();
		const owners = new Map<string, string>();
		const entry = (id: string, name: string | null, thisDevice: boolean) => {
			let found = devices.get(id);
			if (!found) {
				found = {
					id,
					name: name ?? "A device",
					online: thisDevice ? true : null,
					thisDevice,
					mine: false,
					owner: null,
					platform: null,
					lastSeenAt: null,
					clones: [],
					offers: [],
				};
				devices.set(id, found);
				if (thisDevice && owner) owners.set(id, owner);
			}
			return found;
		};
		for (const project of projects) {
			for (const clone of project.clones) {
				entry(clone.deviceId, clone.deviceName, clone.thisDevice).clones.push({
					projectId: project.id,
					projectName: project.name,
				});
			}
		}
		for (const offer of offers) {
			entry(
				offer.deviceId,
				offer.deviceName,
				offer.deviceId === ports.self.id,
			).offers.push({
				profile: offer.profile,
				profileName: offer.profileName,
				permissionCap: offer.permissionCap,
				sessionCap: offer.sessionCap,
			});
			if (offer.by && !owners.has(offer.deviceId)) {
				owners.set(offer.deviceId, offer.by);
			}
		}
		for (const device of devices.values()) {
			if (!device.thisDevice) {
				const paired = await ports.registry.get(device.id);
				if (paired) {
					device.online = paired.revokedAt === null && paired.online;
					device.platform = paired.platform;
					device.lastSeenAt = paired.lastSeenAt;
					owners.set(device.id, paired.ownerId);
				}
			}
			const ownerId = owners.get(device.id);
			if (ownerId) {
				device.mine = ownerId === me;
				device.owner =
					(await ports.spaceReads.memberName(spaceId, ownerId)) ??
					(await ports.memberships.personNames([ownerId])).get(ownerId) ??
					null;
			}
		}
		return [...devices.values()];
	};
