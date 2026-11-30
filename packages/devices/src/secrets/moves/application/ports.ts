import type { ConnectionStore } from "@nightshift/engine/settings";
import type { WorkRelay } from "../../../contract";

/** @filledBy devices/devices */
export type OtherDevices = {
	get(id: string): Promise<{
		id: string;
		name: string;
		ownerId: string | null;
		homeHost: string | null;
		revokedAt: number | null;
	} | null>;
};

/** @filledBy devices/work */
export type MoveWork = Pick<WorkRelay, "call" | "online">;

/** @filledBy engine/settings */
export type OwnSecrets = Pick<
	ConnectionStore,
	"moveSecret" | "moveToProject" | "removeSecret"
>;
