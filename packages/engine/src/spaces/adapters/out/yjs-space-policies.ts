import {
	type SpaceDocuments,
	setSpaceUsage,
	spaceUsageOn,
} from "../../../documents";
import type { SpacePolicies } from "../../application/ports";

export function yjsSpacePolicies(
	documents: Pick<SpaceDocuments, "open" | "openAll">,
): SpacePolicies {
	return {
		async setUsage(spaceId, enabled) {
			const document = await documents.open(spaceId);
			if (document.hostedElsewhere) return false;
			await setSpaceUsage(document, enabled);
			return true;
		},
		async usageOn() {
			const spaces = await documents.openAll();
			return spaces.map(spaceUsageOn);
		},
	};
}
