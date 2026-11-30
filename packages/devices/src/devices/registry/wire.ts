import { randomUUID } from "node:crypto";
import { wireSpaces } from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import {
	type DeviceRows,
	deviceDocumentName,
	type PeerContext,
} from "@nightshift/engine";
import { now as timeNow } from "@nightshift/time";
import type { BatchItem } from "drizzle-orm/batch";
import { thisComputer } from "../../machine";
import { drizzleDeviceStore } from "./adapters/out/drizzle-device-store";
import { adoptSelfDevice } from "./application/adopt-self-device";
import { closeStalePresence } from "./application/close-stale-presence";
import { describeDevice } from "./application/describe-device";
import { ensureSelfDevice } from "./application/ensure-self-device";
import { findDevice } from "./application/find-device";
import { findKeptDocumentOwner } from "./application/find-kept-document-owner";
import { findSameMachine } from "./application/find-same-machine";
import { forgetDevice } from "./application/forget-device";
import { joinDevice } from "./application/join-device";
import { listDeviceNames } from "./application/list-device-names";
import { listDevices } from "./application/list-devices";
import { markDeviceSeen } from "./application/mark-device-seen";
import type {
	DeviceFacts,
	DeviceStore,
	PersonalSpaces,
} from "./application/ports";
import { revokeDevice } from "./application/revoke-device";
import { setSelfOwner } from "./application/set-self-owner";
import { sweepPresence } from "./application/sweep-presence";
import type { DevicePresence, PairedDevice } from "./domain/paired-device";

export type RegistryDeps = {
	db: Database;
	newId?: () => string;
};

export type PairedDeps = {
	logFact: PeerContext["logFact"];
	history: Pick<PeerContext["history"], "devicePresence" | "lastWalkerSeq">;
	deviceRows: DeviceRows;
	presence?: DevicePresence;
	now?: () => number;
};

export type DeviceRegistry = {
	describe(
		id: string,
		facts: { name: string; dev: boolean; machine?: string | undefined },
	): Promise<void>;
	sameMachine(
		ownerId: string,
		machine: string,
		exceptId: string,
	): Promise<PairedDevice | null>;
	join(input: {
		id: string;
		name: string;
		platform: string;
		ownerId: string;
		homeHost: string | null;
		machine?: string | undefined;
	}): Promise<PairedDevice>;
	get(id: string): Promise<PairedDevice | null>;
	list(ownerId: string): Promise<PairedDevice[]>;
	seen(id: string): Promise<void>;
	sweep(offlineAfterMs: number): Promise<void>;
	revoke(id: string): Promise<void>;
	forget(id: string): Promise<void>;
	keptDocumentOwner(documentName: string): Promise<string | null>;
	lastWalkerSeq(deviceId: string): Promise<number>;
	adopt(deviceId: string, lastSeq?: number): Promise<void>;
	selfOwnerId(): Promise<string | null>;
	homePersons(): Promise<string[]>;
};

export type Registry = {
	ensureSelfDevice: ReturnType<typeof ensureSelfDevice>;
	readSelfOwner: DeviceStore["selfOwnerId"];
	setSelfOwner: ReturnType<typeof setSelfOwner>;
	listDeviceNames: ReturnType<typeof listDeviceNames>;
	listHomePersons: DeviceStore["homePersons"];
	paired(engine: PairedDeps): DeviceRegistry;
};

export function wireRegistry(deps: RegistryDeps): Registry {
	const { db } = deps;
	const bound = wireSpaces({ db });
	const spaces: PersonalSpaces = {
		idOf: (personId) => bound.personal.findPersonalSpaceBySlug({ personId }),
	};
	const store = drizzleDeviceStore(db);
	const ports = {
		store,
		spaces,
		computer: thisComputer,
		newId: deps.newId ?? randomUUID,
		documentPrefix: deviceDocumentName(""),
	};

	function paired(engine: PairedDeps): DeviceRegistry {
		const facts: DeviceFacts = {
			log: (fact, before) =>
				before
					? engine.logFact(fact, {
							before: before as unknown as BatchItem<"sqlite">[],
						})
					: engine.logFact(fact),
		};
		const withEngine = {
			...ports,
			facts,
			history: engine.history,
			engineRows: engine.deviceRows,
			online: engine.presence ?? new Map<string, number>(),
			now: engine.now ?? timeNow,
		};
		const ready = closeStalePresence(withEngine)().catch((error) => {
			console.error("Device presence was not tidied up:", error);
		});
		const join = joinDevice(withEngine);
		const describe = describeDevice(withEngine);
		const sameMachine = findSameMachine(withEngine);
		const get = findDevice(withEngine);
		const list = listDevices(withEngine);
		const seen = markDeviceSeen(withEngine);
		const sweep = sweepPresence(withEngine);
		const revoke = revokeDevice(withEngine);
		const forget = forgetDevice(withEngine);
		const keptOwner = findKeptDocumentOwner(withEngine);
		const adopt = adoptSelfDevice(withEngine);
		return {
			async join(input) {
				await ready;
				return join(input);
			},
			describe: (id, said) => describe({ id, ...said }),
			sameMachine: (ownerId, machine, exceptId) =>
				sameMachine({ ownerId, machine, exceptId }),
			get: (id) => get({ id }),
			list: (ownerId) => list({ ownerId }),
			async seen(id) {
				await ready;
				return seen({ id });
			},
			async sweep(offlineAfterMs) {
				await ready;
				return sweep({ offlineAfterMs });
			},
			async revoke(id) {
				await ready;
				return revoke({ id });
			},
			async forget(id) {
				await ready;
				return forget({ id });
			},
			keptDocumentOwner: (documentName) => keptOwner({ documentName }),
			lastWalkerSeq: (deviceId) => engine.history.lastWalkerSeq(deviceId),
			adopt: (deviceId, lastSeq) =>
				adopt(lastSeq === undefined ? { deviceId } : { deviceId, lastSeq }),
			selfOwnerId: () => store.selfOwnerId(),
			homePersons: () => store.homePersons(),
		};
	}

	return {
		ensureSelfDevice: ensureSelfDevice(ports),
		readSelfOwner: () => store.selfOwnerId(),
		setSelfOwner: setSelfOwner(ports),
		listDeviceNames: listDeviceNames(ports),
		listHomePersons: () => store.homePersons(),
		paired,
	};
}
