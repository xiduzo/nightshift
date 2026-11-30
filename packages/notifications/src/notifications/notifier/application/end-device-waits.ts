import type { WaitTracker } from "../domain/wait-tracker";
import type { CloseNotice } from "./close-notice";

export type EndDeviceWaitsPorts = {
	waits: Pick<WaitTracker, "due">;
	close(notice: CloseNotice): Promise<void>;
};

export type EndDeviceWaits = { at: number };

export const endDeviceWaits =
	(ports: EndDeviceWaitsPorts) =>
	async ({ at }: EndDeviceWaits): Promise<void> => {
		for (const { spaceId, key } of ports.waits.due(at)) {
			await ports.close({ spaceId, key });
		}
	};
