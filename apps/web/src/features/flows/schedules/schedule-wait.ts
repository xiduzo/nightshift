import { DEFAULT_CLEANER_WAIT_MINUTES, type Schedule } from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { settingsQueries } from "@/features/settings";

export function useScheduleWait(schedule: Schedule | null) {
	const waitsAtFirst = useQuery({
		...settingsQueries.get(),
		meta: { quietErrors: true },
	}).data?.values.cleanerWaitNewSchedules;
	return useState(
		schedule?.cleanerWaitMinutes?.toString() ??
			(schedule === null && waitsAtFirst
				? String(DEFAULT_CLEANER_WAIT_MINUTES)
				: ""),
	);
}
