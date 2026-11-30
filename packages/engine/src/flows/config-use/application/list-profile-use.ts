import type { ProfileStore, ProfileView } from "../../../settings";
import {
	type FlowRef,
	flowUse,
	profileUseKey,
	readSpaceFlows,
} from "../domain/flow-use";
import type { Asker } from "../domain/secret-users";
import type { SpaceViews, ThisDevice } from "./ports";

export type ListProfileUsePorts = {
	device: ThisDevice;
	spaces: SpaceViews;
	profiles: Pick<ProfileStore, "list">;
};

export type ProfileInUse = ProfileView & {
	usedBy: (FlowRef & { nodeIds: string[] })[];
};

export const listProfileUse =
	(ports: ListProfileUsePorts) =>
	async (request: { at: Asker }): Promise<ProfileInUse[]> => {
		const use = flowUse(await readSpaceFlows(ports.spaces.open(request.at)));
		return ports.profiles.list().map((p) => ({
			...p,
			usedBy: use.profiles.get(profileUseKey(ports.device.id, p.id)) ?? [],
		}));
	};
