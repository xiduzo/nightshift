import {
	PUSH_ACTION,
	type PushData,
	type PushRoute,
	type ReadGate,
	type ShownNotification as Shown,
	staleGates,
} from "@nightshift/client";
import { isRecord } from "@nightshift/flows";

export function taskDataOf(payload: unknown): Record<string, unknown> | null {
	if (!isRecord(payload)) return null;
	const data = isRecord(payload.data) ? payload.data : payload;
	if (typeof data.dataString === "string") {
		try {
			const parsed: unknown = JSON.parse(data.dataString);
			if (isRecord(parsed)) return parsed;
		} catch {}
	}
	if (isRecord(data.body)) return data.body;
	return data;
}

export type ActionAnswer = { runId: string; stepId: string; choice: string };

export function answerOfAction(
	actionId: string,
	data: PushData | null,
): ActionAnswer | null {
	if (data?.kind !== "gate-opened") return null;
	if (!data.runId || !data.stepId || data.options?.length !== 2) return null;
	const index =
		actionId === PUSH_ACTION.approve
			? 0
			: actionId === PUSH_ACTION.reject
				? 1
				: -1;
	const option = data.options[index];
	if (!option) return null;
	return { runId: data.runId, stepId: data.stepId, choice: option.id };
}

export type ShownNotification = Shown & { id: string };

export function shownAtMs(date: number): number {
	return date < 1e11 ? Math.round(date * 1000) : date;
}

export function shownWithKey(
	shown: ShownNotification[],
	key: string,
): string[] {
	return shown.filter((item) => item.key === key).map((item) => item.id);
}

export function staleShown(
	shown: ShownNotification[],
	open: readonly ReadGate[],
	readAt: number,
): string[] {
	return staleGates(shown, open, readAt).map((item) => item.id);
}

export type InFrontPlace = {
	pathname: string;
};

export function showInFront(data: PushData | null, place: InFrontPlace) {
	if (!data) return false;
	if (data.kind === "device-wait" || data.kind === "flow-needs-a-look") {
		return data.runId !== null && place.pathname !== `/runs/${data.runId}`;
	}
	if (data.kind !== "gate-opened" && data.kind !== "gates-waiting") {
		return false;
	}
	if (place.pathname === "/") return false;
	if (data.runId && data.stepId) {
		return place.pathname !== `/gates/${data.runId}/${data.stepId}`;
	}
	return true;
}

export type PhoneRoute =
	| {
			pathname: "/gates/[runId]/[stepId]";
			params: { runId: string; stepId: string };
	  }
	| { pathname: "/runs/[runId]"; params: { runId: string } }
	| { pathname: "/" };

export function phoneRouteOf(route: PushRoute): PhoneRoute {
	switch (route.to) {
		case "gate":
			return {
				pathname: "/gates/[runId]/[stepId]",
				params: { runId: route.runId, stepId: route.stepId },
			};
		case "run":
			return { pathname: "/runs/[runId]", params: { runId: route.runId } };
		case "inbox":
			return { pathname: "/" };
	}
}

export type PushReads = { runId: string | null; gates: boolean };

export function pushReadsOf(route: PushRoute): PushReads {
	switch (route.to) {
		case "gate":
			return { runId: route.runId, gates: true };
		case "run":
			return { runId: route.runId, gates: false };
		case "inbox":
			return { runId: null, gates: true };
	}
}

export type PushPermission = "ask" | "on" | "off";

export function permissionOf(status: {
	granted: boolean;
	canAskAgain: boolean;
	iosStatus?: number;
}): PushPermission {
	if (status.granted) return "on";
	if (status.iosStatus === 3 || status.iosStatus === 4) return "on";
	return status.canAskAgain ? "ask" : "off";
}
