import type { DeviceKeyAccess, DeviceKeyPermission } from "@nightshift/auth";
import type { KeyStoreKind } from "@nightshift/engine";
import type { DeviceCopy } from "@nightshift/engine/settings";
import type {
	Caller,
	HostHello,
	LeaveResult,
	MergePending,
	MergePreview,
	MergeResult,
	PairingRedeemed,
	PairingStart,
	PhoneView,
	SecretMove,
} from "../../../../contract";
import type {
	HostRole,
	HostSpaceRef,
	JoinProgress,
	LinkedHost,
} from "../../../../links";
import type {
	PersonalSecretsHost,
	ProjectSecretsHost,
	SecretMovesHost,
} from "../../../../secrets";
import type { PairedDevice } from "../../../registry";

export type DevicesOverview = {
	thisComputer: {
		id: string;
		name: string;
		platform: string;
		keyStore: KeyStoreKind;
		host: {
			enabled: boolean;
			addresses: string[];
			reachable: "this-computer" | "network";
			restartNeeded: boolean;
			fingerprint: string | null;
		};
		hosts: (LinkedHost & { spaces: HostSpaceRef[] })[];
	} | null;
	devices: (PairedDevice & {
		update: string | null;
	})[];
};

export type OtherDeviceView = Omit<DeviceCopy, "deviceId" | "name"> & {
	id: string;
	name: string;
	online: boolean | null;
};

export type PairingReviewView = {
	userCode: string;
	hostAdmin: boolean;
	home: boolean | null;
	status: "pending" | "approved" | "denied";
	device: { id: string; name: string | null; platform: string | null };
	fingerprint: string | null;
};

export type Devices = {
	overview(input: {
		personId: string;
		owner: boolean;
	}): Promise<DevicesOverview>;
	startPairing(input: {
		deviceId: string;
		name: string;
		platform: string;
		home?: boolean;
	}): Promise<PairingStart>;
	redeemPairing(input: {
		deviceCode: string;
		deviceId: string;
		home: boolean;
		address: string;
	}): Promise<PairingRedeemed>;
	review(
		headers: Headers,
		userCode: string,
		personId: string,
	): Promise<PairingReviewView>;
	approve(headers: Headers, userCode: string): Promise<void>;
	deny(headers: Headers, userCode: string): Promise<void>;
	revoke(personId: string, deviceId: string): Promise<void>;
	forget(personId: string, deviceId: string): Promise<void>;
	admit(
		key: DeviceKeyAccess | null,
		need: DeviceKeyPermission | undefined,
		version: number | null,
		askedHost: string | null,
	): Promise<Caller>;
	hello(key: DeviceKeyAccess): Promise<HostHello>;
	personalSecrets: PersonalSecretsHost;
	projectSecrets: ProjectSecretsHost;
	secretMoves: SecretMovesHost;
	others(ownerId: string): Promise<OtherDeviceView[]>;
	moveSecretOn(deviceId: string, name: string, move: SecretMove): Promise<void>;
	hostOf(spaceId: string): Promise<string | null>;
	phonesAt(hostId: string): Promise<PhoneView[]>;
	removePhoneAt(hostId: string, phoneId: string): Promise<void>;
	mergePending(): Promise<MergePending>;
	mergePreview(input: { join?: readonly string[] }): Promise<MergePreview>;
	merge(input: { join?: readonly string[] }): Promise<MergeResult>;
	leave(): Promise<LeaveResult>;
	join(
		input: { url: string; role: HostRole },
		signal?: AbortSignal,
	): AsyncIterable<JoinProgress>;
};
