import { usageAllowed } from "../domain/policy";
import type { SpacePolicies } from "./ports";

export type ReadUsageAllowedPorts = {
	spacePolicies: Pick<SpacePolicies, "usageOn">;
};

export const readUsageAllowed =
	(ports: ReadUsageAllowedPorts) => async (): Promise<boolean> =>
		usageAllowed(await ports.spacePolicies.usageOn());
