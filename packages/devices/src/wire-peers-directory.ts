import type { Database } from "@nightshift/db";
import type { DeviceDirectory } from "@nightshift/engine";
import { wireRegistry } from "./devices";
import { createHostSpaces } from "./links";

export function deviceDirectory(db: Database): DeviceDirectory {
	const hostSpaces = createHostSpaces(db);
	const registry = wireRegistry({ db });
	return {
		selfId: async () => (await registry.ensureSelfDevice()).id,
		selfOwnerId: () => registry.readSelfOwner(),
		names: (ids) => registry.listDeviceNames({ ids }),
		hostedElsewhere: async (spaceId) =>
			(await hostSpaces.hostOf(spaceId)) !== null,
		hostOf: (spaceId) => hostSpaces.hostOf(spaceId),
	};
}
