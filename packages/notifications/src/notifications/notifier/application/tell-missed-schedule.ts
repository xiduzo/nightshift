import type { ScheduleMissed } from "@nightshift/engine";
import { scheduleMissedKey } from "../../../contract";
import { scheduleMissedWords } from "../domain/words";
import type { TellPeople } from "./tell-people";

export type TellMissedSchedulePorts = {
	now(): number;
	tell(notice: TellPeople): Promise<void>;
};

export const tellMissedSchedule =
	(ports: TellMissedSchedulePorts) =>
	async (missed: ScheduleMissed): Promise<void> => {
		await ports.tell({
			kind: "schedule-missed",
			key: scheduleMissedKey(missed),
			ids: { spaceId: missed.spaceId, runId: "", stepId: null },
			inApp: false,
			words: (settings) =>
				scheduleMissedWords({
					flow: missed.flow,
					at: missed.at,
					timeZone: settings.timeZone,
					now: ports.now(),
				}),
		});
	};
