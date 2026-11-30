import type { AgentProfileSettings } from "@nightshift/flows";

export type Placement = {
	deviceId: string;
	name: string;
	thisDevice: boolean;
	offers?: string[];
	dev?: boolean;
	ownerName?: string;
	lastRun?: boolean;
	default?: boolean;
};

export type DeviceProfile = {
	id: string;
	name: string;
	kind: "agent" | "model";
	permissionMode?: AgentProfileSettings["permissionMode"];
};

export type OwnDevice = Omit<Placement, "lastRun" | "default"> & {
	online: boolean;
	hasClone: boolean;
	profiles?: DeviceProfile[];
};
