import type { ProfileSettings } from "@nightshift/flows";
import { knownProfiles } from "../domain/device-copy";
import type { DeviceDocuments } from "./ports";

export type ReadLastKnownProfilesPorts = {
	documents: Pick<DeviceDocuments<unknown>, "readKept" | "readStoredCopy">;
};

export const readLastKnownProfiles =
	(ports: ReadLastKnownProfilesPorts) =>
	async (request: {
		deviceId: string;
	}): Promise<Map<
		string,
		{ name: string; settings: ProfileSettings }
	> | null> => {
		const record =
			(await ports.documents.readKept(request.deviceId)) ??
			(await ports.documents.readStoredCopy(request.deviceId));
		return record ? knownProfiles(record.profiles) : null;
	};
