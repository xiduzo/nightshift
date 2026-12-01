import { RoleRefusal } from "@nightshift/auth";
import {
	type AuthSpaceMembersDeps,
	authSpaceMembers,
} from "./adapters/out/auth-space-members";
import { logRunRecords } from "./adapters/out/log-run-records";
import { mayAct } from "./application/may-act";
import { openRun } from "./application/open-run";
import { openSpace } from "./application/open-space";

export type AccessDeps = {
	log: Parameters<typeof logRunRecords>[0];
	members: AuthSpaceMembersDeps;
};

export type Access = {
	openRun: ReturnType<typeof openRun>;
	openSpace: ReturnType<typeof openSpace>;
	mayAct: ReturnType<typeof mayAct>;
};

export function wireAccess(deps: AccessDeps): Access {
	const ports = {
		runs: logRunRecords(deps.log),
		members: authSpaceMembers(deps.members),
		RoleRefusal,
	};
	return {
		openRun: openRun(ports),
		openSpace: openSpace(ports),
		mayAct: mayAct(ports),
	};
}
