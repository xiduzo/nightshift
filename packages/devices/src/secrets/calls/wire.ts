import type { DeviceLinks, HostLinks } from "../../links";
import { linkHostCalls } from "./adapters/out/link-host-calls";
import type { HostCalls } from "./application/ports";

export type CallsDeps = {
	hostLinks: Pick<HostLinks, "home">;
	links(): Pick<DeviceLinks, "get">;
};

export function wireCalls(deps: CallsDeps): HostCalls {
	return linkHostCalls(deps);
}
