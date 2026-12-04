import {
	type DeviceDirectory,
	HostUnreachableError,
	type Relay,
} from "../../../../contract";
import type { HostHolds } from "../../application/ports";

export type RelayHostHoldsDeps = {
	directory: Pick<DeviceDirectory, "hostedElsewhere">;
	relay?: Pick<Relay, "heldStarts" | "startHeldNow" | "cancelHeld">;
};

export function relayHostHolds(deps: RelayHostHoldsDeps): HostHolds {
	const { directory, relay } = deps;
	return {
		hostedElsewhere: (spaceId) => directory.hostedElsewhere(spaceId),
		list: async (input) => (relay ? relay.heldStarts(input) : []),
		async startNow(input) {
			if (!relay) throw new HostUnreachableError();
			return relay.startHeldNow(input);
		},
		async cancel(input) {
			if (!relay) throw new HostUnreachableError();
			return relay.cancelHeld(input);
		},
	};
}
