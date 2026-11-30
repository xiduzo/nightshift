import type { OwnDevice } from "@nightshift/engine";
import type { DeviceRegistry } from "../../registry";

import {
	fromCopies,
	fromHost,
	othersPaired,
} from "../domain/devices-of-person";
import { hasProject, projectOn } from "../domain/takes-work";
import type {
	DeviceCopies,
	HostDevices,
	OtherDevices,
	SpacePeople,
	SpaceProjects,
	Spaces,
	ThisComputer,
} from "./ports";

export type ListOwnDevicesPorts = {
	here: Pick<ThisComputer, "device" | "walkerId" | "ownProfiles">;
	spaces: Spaces;
	people: Pick<SpacePeople, "personInSpace" | "ownerIn" | "keptByHomeHost">;
	registry: Pick<DeviceRegistry, "list">;
	projects: SpaceProjects;
	copies: DeviceCopies;
	host: HostDevices;
	others: Pick<OtherDevices, "online">;
};

export function listOwnDevices(ports: ListOwnDevicesPorts) {
	const { here, spaces, people, registry, projects, copies, host } = ports;

	async function copiesFor(spaceId: string, personId: string) {
		if (!(await people.keptByHomeHost(spaceId))) return [];
		const owner = await people.ownerIn(spaceId);
		return owner === personId ? copies.list() : [];
	}

	return async (
		spaceId: string,
		personId: string,
		projectId: string,
	): Promise<OwnDevice[]> => {
		const project = await projects.find(projectId, spaceId);
		const selfId = await here.walkerId();
		const profiles = here.ownProfiles();
		const self: OwnDevice = {
			deviceId: selfId,
			name: here.device.name,
			thisDevice: true,
			online: true,
			hasClone: hasProject(project, project.repoPath !== null),
			...(profiles ? { profiles: [...profiles] } : {}),
		};
		if ((await spaces.hostOf(spaceId)) !== null) {
			const own = await copiesFor(spaceId, personId);
			const listed = await host.list({ spaceId, projectId });
			if (listed) return [self, ...fromHost(listed, own, selfId)];
			const { deviceName } = await spaces.open(spaceId);
			const clones = await projects.clones(spaceId, projectId);
			return [
				self,
				...fromCopies(own, {
					deviceName,
					hasProject: projectOn(project, clones),
				}),
			];
		}
		const has = projectOn(project, await projects.clones(spaceId, projectId));
		const others: OwnDevice[] = [];
		for (const d of othersPaired(await registry.list(personId), selfId)) {
			const known = (await copies.kept(d.id))?.profiles;
			others.push({
				deviceId: d.id,
				name: d.name,
				thisDevice: false,
				online: await ports.others.online(d.id, spaceId),
				hasClone: has(d.id),
				...(d.dev ? { dev: true } : {}),
				...(known ? { profiles: known } : {}),
			});
		}
		return [self, ...others];
	};
}
