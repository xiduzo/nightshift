import type { HostClient } from "../../../contract";

export type HostCalls = {
	home(): Promise<{ hostId: string; personId: string } | null>;
	ask<T>(
		hostId: string,
		onHost: (client: HostClient) => Promise<T>,
		options: { deadlineMs: number },
	): Promise<T>;
};
