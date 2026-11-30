import type { DevicePresence, PendingPairings } from "./devices";
import { createOfferUse, type OfferUse } from "./devices";
import type { AppliedCommands } from "./exchange";
import { createWorkHub, type ServedCalls, type WorkHub } from "./work";

export type KeptDevices = {
	nightshiftDevices?: Handover;
	nightshiftDevicesStart?: Promise<void>;
};

export type Handover = {
	readonly hub: WorkHub;
	readonly offerUse: OfferUse;
	readonly presence: DevicePresence;
	readonly pending: PendingPairings;
	readonly hosts: Map<
		string,
		{ applied: AppliedCommands; served: ServedCalls }
	>;
	wake(deviceId: string): void;
	release(): Promise<void>;
};

export async function takeOver(kept: KeptDevices): Promise<Handover> {
	const before = kept.nightshiftDevices;
	if (before) {
		await before.release();
		before.wake = () => {};
		before.release = async () => {};
		return before;
	}
	const handover: Handover = {
		hub: createWorkHub({ onBack: (deviceId) => handover.wake(deviceId) }),
		offerUse: createOfferUse(),
		presence: new Map(),
		pending: new Map(),
		hosts: new Map(),
		wake: () => {},
		release: async () => {},
	};
	return handover;
}

export async function letGo(engine: {
	dispose(): Promise<void>;
}): Promise<void> {
	await engine.dispose().catch((error) => {
		console.error(
			"The engine before the reload did not let go of its runs:",
			error,
		);
	});
}
