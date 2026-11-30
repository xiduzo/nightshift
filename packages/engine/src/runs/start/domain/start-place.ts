import type { Placement, StartRunInput } from "../../../contract";

export type StartPlace =
	| { walker: "host"; startedFrom: string; deviceId?: string }
	| { walker: "here"; deviceId?: string };

export const SCHEDULE_PROJECT_MISSING =
	"The computer that runs schedules does not have this project. Add it there.";

export function placeOf(
	start: Pick<StartRunInput, "deviceId">,
	startedFrom: string | null,
): StartPlace {
	if (startedFrom !== null) {
		return {
			walker: "host",
			startedFrom,
			...(start.deviceId !== undefined ? { deviceId: start.deviceId } : {}),
		};
	}
	return start.deviceId !== undefined
		? { walker: "here", deviceId: start.deviceId }
		: { walker: "here" };
}

export function usable(placement: Placement): boolean {
	return placement.offers === undefined || placement.offers.length > 0;
}

export function defaultOf(list: readonly Placement[]): Placement | null {
	return (
		list.find((p) => p.thisDevice && usable(p)) ??
		list.find((p) => p.lastRun && usable(p)) ??
		list.find((p) => p.offers === undefined) ??
		list[0] ??
		null
	);
}

export function markDefault(
	list: readonly Placement[],
	lastRun: string | null,
): Placement[] {
	const marked = list.map((p) =>
		p.deviceId === lastRun ? { ...p, lastRun: true } : p,
	);
	const chosen = defaultOf(marked);
	return marked.map((p) => (p === chosen ? { ...p, default: true } : p));
}
