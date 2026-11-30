import type { DeviceDocuments } from "../../application/ports";
import type { DeviceRecord } from "../../domain/device-copy";

function emptyRecord(deviceId: string): DeviceRecord {
	return {
		copy: {
			deviceId,
			name: null,
			platform: null,
			profiles: [],
			secrets: [],
			checkedAt: null,
		},
		profiles: [],
	};
}

export function inMemoryDeviceDocuments() {
	const kept = new Map<string, DeviceRecord>();
	const copies = new Map<string, DeviceRecord>();
	const dropped: string[] = [];
	const twin = {
		copyIds: async () => [...copies.keys()],
		async openCopy(deviceId: string) {
			const record = copies.get(deviceId) ?? emptyRecord(deviceId);
			copies.set(deviceId, record);
			return { record, doc: record, syncName: `device:${deviceId}` };
		},
		async dropCopy(deviceId: string) {
			dropped.push(deviceId);
			copies.delete(deviceId);
		},
		readKept: async (deviceId: string) => kept.get(deviceId) ?? null,
		readStoredCopy: async (deviceId: string) => copies.get(deviceId) ?? null,
		sync(record: DeviceRecord) {
			copies.set(record.copy.deviceId, record);
		},
		keep(record: DeviceRecord) {
			kept.set(record.copy.deviceId, record);
		},
		dropped,
	};
	return twin satisfies DeviceDocuments<DeviceRecord>;
}
