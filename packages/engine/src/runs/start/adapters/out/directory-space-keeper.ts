import type { DeviceDirectory, Relay } from "../../../../contract";
import type { SpaceKeeper } from "../../application/ports";

export type DirectorySpaceKeeperDeps = {
	directory: Pick<DeviceDirectory, "hostedElsewhere" | "hostOf">;
	relay?: Pick<Relay, "reachable">;
};

export function directorySpaceKeeper(
	deps: DirectorySpaceKeeperDeps,
): SpaceKeeper {
	const { directory, relay } = deps;
	return {
		hostedElsewhere: (spaceId) => directory.hostedElsewhere(spaceId),
		reachable: async (spaceId) => (relay ? relay.reachable(spaceId) : false),
		hostOf: (spaceId) => directory.hostOf(spaceId),
	};
}
