import type { EndDeviceWaits } from "./end-device-waits";
import type { EndQuietHours } from "./end-quiet-hours";
import type { PruneDeliveries } from "./prune-deliveries";
import type { SendHeldPushes } from "./send-held-pushes";

export type RunChecksPorts = {
	now(): number;
	endWaits(request: EndDeviceWaits): Promise<void>;
	sendHeld(request: SendHeldPushes): Promise<void>;
	endQuiet(request: EndQuietHours): Promise<void>;
	prune(request: PruneDeliveries): Promise<void>;
};

export const runChecks = (ports: RunChecksPorts) => async (): Promise<void> => {
	const at = ports.now();
	await ports.endWaits({ at });
	await ports.sendHeld({ at });
	await ports.endQuiet({ at });
	await ports.prune({ at });
};
