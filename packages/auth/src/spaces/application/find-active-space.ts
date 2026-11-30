import type { SpaceStore } from "./ports";

export type FindActiveSpacePorts = {
	spaceStore: Pick<SpaceStore, "roleOf">;
	ensurePersonalSpace: (request: { personId: string }) => Promise<string>;
};

export type FindActiveSpace = {
	personId: string;
	activeSpaceId?: string | null;
};

export const findActiveSpace =
	(ports: FindActiveSpacePorts) =>
	async (request: FindActiveSpace): Promise<string> => {
		const { personId, activeSpaceId: active } = request;
		if (active && (await ports.spaceStore.roleOf(personId, active))) {
			return active;
		}
		return ports.ensurePersonalSpace({ personId });
	};
