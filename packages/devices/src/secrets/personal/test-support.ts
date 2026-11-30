import { inMemoryHostCalls } from "../calls/adapters/out/in-memory-host-calls";
import { keptStores } from "../kept/test-support";

export async function personalSecrets() {
	const { personal, personalRows } = await keptStores();
	return { store: personal, rows: personalRows };
}

export async function personalPorts() {
	return {
		...(await personalSecrets()),
		calls: inMemoryHostCalls(),
		ownerId: "person-ada",
		selfId: "device-self",
		deadlineMs: 20_000,
	};
}
