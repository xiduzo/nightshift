import type { SpaceEngine, SpaceFlows } from "@nightshift/engine";
import type {
	CliToolStore,
	ConnectionStore,
} from "@nightshift/engine/settings";
import type { FlowPlace } from "@nightshift/flows";

export type PlaceDeps = {
	space: Pick<SpaceEngine, "listDevices"> & { flows: Pick<SpaceFlows, "map"> };
	cliTools: Pick<CliToolStore, "list">;
	connections: Pick<ConnectionStore, "list">;
	withoutFolder?: (projectId: string) => Promise<boolean>;
};

export async function flowPlace(
	deps: PlaceDeps,
	projectId: string,
	name: string,
): Promise<FlowPlace> {
	const [flows, devices, withoutFolder] = await Promise.all([
		deps.space.flows.map(projectId).catch(() => undefined),
		deps.space.listDevices(projectId).catch(() => undefined),
		deps.withoutFolder?.(projectId).catch(() => undefined),
	]);
	return {
		flows,
		name,
		devices,
		connections: deps.connections.list().map((connection) => connection.name),
		cliTools: deps.cliTools.list().map((tool) => ({
			name: tool.name,
			program: tool.program,
			signsIn: tool.login !== null,
		})),
		folder: withoutFolder === undefined ? undefined : !withoutFolder,
	};
}
