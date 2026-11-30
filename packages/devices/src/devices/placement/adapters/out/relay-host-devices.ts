import { HostUnreachableError } from "@nightshift/engine";
import { Refusal } from "@nightshift/refusal";
import type { HostRelay } from "../../../../contract";
import type { HostDevices } from "../../application/ports";

export function relayHostDevices(
	relay: Pick<HostRelay, "devices"> | null,
): HostDevices {
	return {
		async list(project) {
			if (!relay) return [];
			try {
				return await relay.devices(project);
			} catch (error) {
				if (
					error instanceof Refusal &&
					!(error instanceof HostUnreachableError)
				) {
					throw error;
				}
				return null;
			}
		},
	};
}
