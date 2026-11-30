import type { Access } from "../access";
import type { SpaceDocuments } from "../documents";
import { yjsSpacePolicies } from "./adapters/out/yjs-space-policies";
import { readUsageAllowed } from "./application/read-usage-allowed";
import { setSpaceUsage } from "./application/set-space-usage";

export type SpacesDeps = {
	access: Pick<Access, "openSpace">;
	documents: Pick<SpaceDocuments, "open" | "openAll">;
};

export type Spaces = {
	setSpaceUsage: ReturnType<typeof setSpaceUsage>;
	readUsageAllowed: ReturnType<typeof readUsageAllowed>;
};

export function wireSpaces(deps: SpacesDeps): Spaces {
	const ports = {
		access: deps.access,
		spacePolicies: yjsSpacePolicies(deps.documents),
	};
	return {
		setSpaceUsage: setSpaceUsage(ports),
		readUsageAllowed: readUsageAllowed(ports),
	};
}
