import { localZone } from "@nightshift/client";
import { GATE_URGENCIES, type GateUrgency } from "@nightshift/flows";

export const HOURS = Array.from(
	{ length: 24 },
	(_, hour) => `${String(hour).padStart(2, "0")}:00`,
);

export function phoneTimeZone(): string {
	return localZone();
}

export function isLastPushUrgency(
	current: readonly GateUrgency[],
	urgency: GateUrgency,
): boolean {
	return current.length === 1 && current[0] === urgency;
}

export function pushUrgenciesWith(
	current: readonly GateUrgency[],
	urgency: GateUrgency,
	on: boolean,
): GateUrgency[] {
	const next = GATE_URGENCIES.filter((level) =>
		level === urgency ? on : current.includes(level),
	);
	return next.length > 0
		? next
		: GATE_URGENCIES.filter((level) => current.includes(level));
}
