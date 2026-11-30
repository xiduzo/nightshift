import type { Database } from "@nightshift/db";
import type { SpaceDocuments } from "../../documents";
import { drizzleProjectStore } from "./adapters/out/drizzle-project-store";
import { yjsSpaceProjects } from "./adapters/out/yjs-space-projects";
import type {
	ProjectStore,
	SpaceProjects,
	ThisDevice,
} from "./application/ports";

export type KeepDeps = {
	db: Database;
	documents: Pick<SpaceDocuments, "open" | "openAll">;
	thisDevice: ThisDevice;
};

export type Keep = {
	store: ProjectStore;
	spaceProjects: SpaceProjects;
};

export function wireKeep(deps: KeepDeps): Keep {
	return {
		store: drizzleProjectStore({
			db: deps.db,
			deviceId: () => deps.thisDevice.deviceId(),
		}),
		spaceProjects: yjsSpaceProjects(deps.documents),
	};
}
