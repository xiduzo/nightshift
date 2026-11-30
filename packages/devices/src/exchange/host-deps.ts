import type { Permissions } from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import type { Engine, PeerProjects, SpaceArchive } from "@nightshift/engine";
import { ORPCError } from "@orpc/server";
import type { OfferCaps, WorkReply, WorkRequest } from "../contract";
import type { HostSpaces } from "../links";
import type { WorkHub } from "../work";
import type { hostRunDoor } from "./host-run-door";
import type { RunHistoryExchange } from "./run-history";

export type HostOffers = {
	list(spaceId: string): Promise<readonly { deviceId: string }[]>;
	publish(
		input: OfferCaps & {
			spaceId: string;
			deviceId: string;
			deviceName: string;
			profile: string;
			profileName: string;
			by: string | null;
		},
	): Promise<void>;
	withdraw(input: {
		spaceId: string;
		deviceId: string;
		profile: string;
		by: string | null;
	}): Promise<void>;
};

export type HostAdmission = {
	serve(
		request: WorkRequest,
		via: { keptHere: true },
		signal: AbortSignal,
	): AsyncIterable<WorkReply>;
};

export type HostDevices = {
	get(
		id: string,
	): Promise<{ ownerId: string; revokedAt: number | null } | null>;
	describe(
		id: string,
		facts: { name: string; dev: boolean; machine?: string | undefined },
	): Promise<void>;
};

export type HostExchangeDeps = {
	db: Database;
	engine: Engine & {
		exchange: RunHistoryExchange;
		offers: HostOffers;
		admission: HostAdmission;
		projects: Pick<
			PeerProjects,
			| "recordClone"
			| "setClones"
			| "addFromRemote"
			| "defineWithoutFolder"
			| "matching"
			| "take"
		>;
		hostSpaces: Pick<HostSpaces, "hostOf">;
		archive: Pick<SpaceArchive, "here">;
	};
	registry: HostDevices;
	selfId: string;
	ownerId: string;
	work: WorkHub;
};

export type HostShared = {
	deps: HostExchangeDeps;
	door: ReturnType<typeof hostRunDoor>;
};

export const STARTS_RUNS: Permissions = { run: ["start"] };

export function forbidden(message: string): never {
	throw new ORPCError("FORBIDDEN", { message });
}
