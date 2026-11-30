import {
	type JsonValue,
	nextTimeOfDay,
	type Schedule,
} from "@nightshift/flows";
import type { StartRunInput } from "../../contract";

export function scheduledStart(
	projectId: string,
	schedule: Schedule,
	flowName: string,
	at: number,
	options: {
		inputs?: Record<string, JsonValue>;
		startedBy?: string;
	} = {},
): StartRunInput {
	const stopAt = schedule.stopAt
		? (nextTimeOfDay(schedule.stopAt, at, schedule.timeZone) ?? undefined)
		: undefined;
	const startedBy = schedule.person ?? options.startedBy;
	return {
		projectId,
		flowName,
		inputs: options.inputs ?? schedule.inputs,
		...(schedule.baseRef ? { baseRef: schedule.baseRef } : {}),
		...(stopAt !== undefined ? { stopAt } : {}),
		...(startedBy ? { startedBy } : {}),
	};
}
