import type { Database } from "@nightshift/db";
import type * as Y from "yjs";
import type { SyncedDocuments } from "../../documents";
import { yjsDeviceDocuments } from "./adapters/out/yjs-device-documents";
import { keepDeviceCopies } from "./application/keep-device-copies";
import { listDeviceCopies } from "./application/list-device-copies";
import { readDeviceCopy } from "./application/read-device-copy";
import { readKeptDeviceCopy } from "./application/read-kept-device-copy";
import { readLastKnownProfiles } from "./application/read-last-known-profiles";
import type { DeviceCopy } from "./domain/device-copy";

export type DeviceCopies = {
	keep(
		devices: readonly { id: string; name: string }[],
	): Promise<{ name: string; doc: Y.Doc }[]>;
	list(): Promise<DeviceCopy[]>;
	get(deviceId: string): Promise<DeviceCopy | null>;
};

export type Copies = {
	forDevice(selfId: string): DeviceCopies;
	readLastKnownProfiles: ReturnType<typeof readLastKnownProfiles>;
	readKeptDeviceCopy: ReturnType<typeof readKeptDeviceCopy>;
};

export function wireCopies(deps: {
	db: Database;
	documents?: SyncedDocuments;
}): Copies {
	const documents = yjsDeviceDocuments(deps);
	return {
		forDevice(selfId) {
			const opened = yjsDeviceDocuments(deps);
			const named = new Map<string, string>();
			const ports = { documents: opened, selfId, named };
			const keep = keepDeviceCopies(ports);
			const list = listDeviceCopies(ports);
			const get = readDeviceCopy(ports);
			return {
				keep,
				list,
				get: (deviceId) => get({ deviceId }),
			};
		},
		readLastKnownProfiles: readLastKnownProfiles({ documents }),
		readKeptDeviceCopy: readKeptDeviceCopy({ documents }),
	};
}
