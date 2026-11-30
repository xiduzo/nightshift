import type { DeviceRecord } from "../domain/device-copy";

export type DeviceDocuments<Doc> = {
	copyIds(): Promise<string[]>;
	openCopy(
		deviceId: string,
	): Promise<{ record: DeviceRecord; doc: Doc; syncName: string }>;
	dropCopy(deviceId: string): Promise<void>;
	readKept(deviceId: string): Promise<DeviceRecord | null>;
	readStoredCopy(deviceId: string): Promise<DeviceRecord | null>;
};
