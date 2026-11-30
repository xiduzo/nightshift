import { HostUnreachableError } from "@nightshift/engine";
import type { HostClient } from "../contract";
import { type CallOptions, type DeviceLinks, unreachable } from "../links";

export type SpaceRoute =
	| { at: "here" }
	| {
			at: "host";
			hostId: string;
			client: HostClient;
			ask<T>(
				use: (client: HostClient, signal: AbortSignal) => Promise<T>,
				options?: CallOptions,
			): Promise<T>;
	  }
	| { at: "unreachable"; hostId: string; because: HostUnreachableError };

export type SpaceRoutes = {
	route(spaceId: string): Promise<SpaceRoute>;
	onHost<T>(
		spaceId: string,
		use: (client: HostClient, signal: AbortSignal) => Promise<T>,
		options?: CallOptions,
	): Promise<T>;
};

export function createSpaceRoutes(deps: {
	hostOf(spaceId: string): Promise<string | null>;
	links(): Pick<DeviceLinks, "get">;
}): SpaceRoutes {
	async function route(spaceId: string): Promise<SpaceRoute> {
		const hostId = await deps.hostOf(spaceId);
		if (hostId === null) return { at: "here" };
		const link = deps.links().get(hostId);
		const client = link?.client();
		if (!link || !client) {
			return { at: "unreachable", hostId, because: unreachable(link?.state()) };
		}
		return {
			at: "host",
			hostId,
			client,
			ask: (use, options) => link.call(use, options),
		};
	}

	return {
		route,
		async onHost(spaceId, use, options) {
			const to = await route(spaceId);
			if (to.at === "unreachable") throw to.because;
			if (to.at === "here") throw new HostUnreachableError();
			return to.ask(use, options);
		},
	};
}
