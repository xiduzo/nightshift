import { planNodes } from "./application/plan-nodes";
import type { DeviceFit } from "./application/ports";

export type PlacementDeps = { fit: DeviceFit };

export function wirePlacement(deps: PlacementDeps): {
	planNodes: ReturnType<typeof planNodes>;
} {
	return { planNodes: planNodes({ fit: deps.fit }) };
}
