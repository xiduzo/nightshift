import type { DeviceRows, PeerContext, RowBatch } from "@nightshift/engine";
import type { DeviceRow, JoinRow } from "../domain/paired-device";

export type DeviceStore = {
	self(): Promise<DeviceRow | null>;
	selfId(): Promise<string | null>;
	selfOwnerId(): Promise<string | null>;
	addSelf(row: { id: string; name: string; platform: string }): Promise<void>;
	setFacts(
		id: string,
		facts: { name: string; platform?: string },
	): Promise<void>;
	setOwner(id: string, personId: string): Promise<void>;
	adopt(move: { row: DeviceRow; to: string; engine: RowBatch }): Promise<void>;
	paired(id: string): Promise<DeviceRow | null>;
	pairedOwners(): Promise<{ id: string; ownerId: string | null }[]>;
	joinRows(row: JoinRow): RowBatch;
	describe(
		id: string,
		facts: { name: string; dev: boolean; machine: string | null | undefined },
	): Promise<void>;
	sameMachine(
		ownerId: string,
		machine: string,
		exceptId: string,
	): Promise<DeviceRow | null>;
	ownedBy(ownerId: string): Promise<DeviceRow[]>;
	markSeen(
		id: string,
		at: number,
	): Promise<{ id: string; ownerId: string | null } | null>;
	revokeRows(id: string, at: number): RowBatch;
	forget(id: string, engine: RowBatch): Promise<void>;
	names(ids: readonly string[]): Promise<Map<string, string>>;
	homePersons(): Promise<string[]>;
};

/** @filledBy engine/wire */
export type DeviceFacts = {
	log(
		fact: Parameters<PeerContext["logFact"]>[0],
		before?: RowBatch,
	): Promise<void>;
};

/** @filledBy engine/wire */
export type DeviceHistory = Pick<
	PeerContext["history"],
	"devicePresence" | "lastWalkerSeq"
>;

/** @filledBy engine/wire */
export type EngineDeviceRows = DeviceRows;

/** @filledBy auth */
export type PersonalSpaces = {
	idOf(personId: string): Promise<string | null>;
};

/** @filledBy devices/machine */
export type ThisComputer = {
	hostName(): string;
	inContainer(): boolean;
	platform(): string;
	env(): Record<string, string | undefined>;
};
