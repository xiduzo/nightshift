import { inMemoryDeviceAuthorizations } from "./in-memory-device-authorizations";

export function inMemoryPairingPorts() {
	return {
		deviceAuthorizations: inMemoryDeviceAuthorizations(),
	};
}
