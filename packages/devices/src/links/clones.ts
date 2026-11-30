import type { PeerProjects } from "@nightshift/engine";
import { Refusal } from "@nightshift/refusal";
import type { HostClient } from "../contract";

export function tellClones(deps: {
	spaces(): Promise<string[]>;
	projects: Pick<PeerProjects, "clonedHere">;
	deviceName(): Promise<string>;
	dev?: boolean;
	machine?: string | null | undefined;
}): (client: HostClient, signal: AbortSignal) => Promise<void> {
	return async (client, signal) => {
		const deviceName = await deps.deviceName();
		for (const spaceId of await deps.spaces()) {
			if (signal.aborted) return;
			const projectIds = await deps.projects.clonedHere(spaceId);
			try {
				await client.sync.setClones(
					{
						spaceId,
						projectIds,
						deviceName,
						dev: deps.dev ?? false,
						...(deps.machine ? { machine: deps.machine } : {}),
					},
					{ signal },
				);
			} catch (error) {
				if (error instanceof Refusal && error.kind === "forbidden") continue;
				throw error;
			}
		}
		await new Promise<void>((resolve) => {
			if (signal.aborted) resolve();
			else signal.addEventListener("abort", () => resolve(), { once: true });
		});
	};
}
