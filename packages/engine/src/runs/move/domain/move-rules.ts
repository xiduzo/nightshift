import { FLOW_VERSION } from "@nightshift/flows";
import type { OwnDevice } from "../../../contract";
import { RunRefusal } from "../../../run-status";

export const WALKS_HERE = "This run already runs on this computer.";

export const NOT_YOUR_DEVICE = "That device is not one of yours.";

export const SIGN_IN = "Sign in to act on this run.";

export const NO_CHECKPOINT = "The archive has no checkpoint of the run.";

export function signedOut(): RunRefusal {
	return new RunRefusal("signed-out", SIGN_IN);
}

export function refuseMoveHere(
	to: string,
	here: { walkerId: string; deviceId: string },
): void {
	if (to === here.walkerId || to === here.deviceId) {
		throw new RunRefusal("walks-here", WALKS_HERE);
	}
}

export function notYourDevice(): RunRefusal {
	return new RunRefusal("not-your-device", NOT_YOUR_DEVICE);
}

export function snapshotVersion(run: {
	flow: string;
	bodyFlows: string;
}): number {
	try {
		const flow = JSON.parse(run.flow) as { version?: unknown };
		const called = Object.values(
			JSON.parse(run.bodyFlows) as Record<string, { version?: unknown }>,
		);
		const versions = [flow, ...called].map((f) =>
			typeof f?.version === "number" ? f.version : FLOW_VERSION,
		);
		return Math.max(...versions);
	} catch {
		return FLOW_VERSION;
	}
}

export function walksThere(
	target: { flowVersion: number; testRuns: boolean },
	run: { flowVersion: number; test: boolean },
): boolean {
	return (
		target.flowVersion >= run.flowVersion && (!run.test || target.testRuns)
	);
}

export function movable(
	devices: readonly OwnDevice[],
	run: { walkerId: string },
	walkedHere: boolean,
): OwnDevice[] {
	return devices.filter(
		(d) =>
			d.offers === undefined &&
			d.online &&
			d.deviceId !== run.walkerId &&
			!(walkedHere && d.thisDevice),
	);
}
