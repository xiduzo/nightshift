import type {
	Device,
	DeviceProfile,
	OwnDevice,
	PeerProjects,
	PlacedRun,
	PlanDevices,
	PlanInput,
	PlannedRun,
} from "@nightshift/engine";
import type { DeviceCopy } from "@nightshift/engine/settings";
import type { Refusal } from "@nightshift/refusal";
import type { WorkFor } from "../../../contract";
import type { DeviceOffer, spaceOffers } from "../../offers";

/** @filledBy devices/wire */
export type ThisComputer = {
	device: Device;
	walkerId(): Promise<string>;
	deviceFor(run: PlacedRun): Device;
	isHost(): boolean;
	ownProfiles(): readonly DeviceProfile[] | null;
	offersHere(spaceId: string): Promise<readonly DeviceOffer[]>;
};

/** @filledBy devices/wire */
export type Spaces = {
	hostOf(spaceId: string): Promise<string | null>;
	open(spaceId: string): Promise<{
		offers(): ReturnType<typeof spaceOffers>;
		deviceName(deviceId: string): string | null;
	}>;
};

/** @filledBy auth */
export type SpacePeople = {
	personInSpace<P extends string | null>(
		spaceId: string,
		personId: P,
	): Promise<string | P>;
	ownerIn(spaceId: string): Promise<string | null>;
	personalSpaceIdBySlug(personId: string): Promise<string | null>;
	personName(personId: string): Promise<string | null>;
	keptByHomeHost(spaceId: string): Promise<boolean>;
	mayUseOffers(spaceId: string, personId: string): Promise<boolean>;
};

/** @filledBy engine/projects */
export type SpaceProjects = Pick<PeerProjects, "find" | "clones">;

/** @filledBy engine/settings */
export type DeviceCopies = {
	list(): Promise<DeviceCopy[]>;
	kept(deviceId: string): Promise<DeviceCopy | null>;
};

export type HostDevices = {
	list(project: {
		spaceId: string;
		projectId: string;
	}): Promise<OwnDevice[] | null>;
};

/** @filledBy devices/wire */
export type OtherDevices = {
	reaches: boolean;
	online(deviceId: string, spaceId: string): boolean | Promise<boolean>;
	at(device: { id: string; name: string }, forRun: WorkFor): Device;
	withoutStarter(device: { id: string; name: string }, forRun: WorkFor): Device;
};

/** @filledBy engine/wire */
export type RunPlanner = Required<
	Pick<PlanDevices, "profileFor" | "lastKnown" | "flows">
> & {
	planNodes(
		start: PlanInput["start"],
		devices: PlanDevices,
		personId: string | null,
		byPerson: boolean,
	): Promise<PlannedRun>;
	unreachable(): Refusal;
};
