import { localZone } from "@nightshift/time";
import type { ComputerPlace } from "../../application/ports";

export function settingsComputerPlace(deps: {
	country(): string | null;
}): ComputerPlace {
	return {
		here: () => ({ country: deps.country(), timeZone: localZone() }),
	};
}
