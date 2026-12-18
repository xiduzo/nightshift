import { readerTimeZone } from "@nightshift/client";
import { DEFAULT_CLEANER_WAIT_MINUTES } from "@nightshift/flows";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { toastFailure } from "@/shared/failure";
import { scheduleMutations, scheduleQueries } from "./queries";
import { plain } from "./schedule-plain";

export type CleanerWait = {
	starts: { starting: number; waiting: number };
	minutes: number;
	busy: boolean;
	apply: () => void;
};

export function useCleanerWait(
	projectId: string,
	flowName: string,
): CleanerWait | null {
	const list = useQuery(scheduleQueries.list(projectId));
	const save = useMutation(
		scheduleMutations.save({
			onSuccess: () =>
				toast.success("Scheduled starts now wait for a cleaner hour."),
			onError: toastFailure("Could not save"),
		}),
	);
	const schedules = list.data?.schedules;
	if (!schedules) return null;
	const starting = schedules.filter((schedule) => schedule.flow === flowName);
	return {
		starts: {
			starting: starting.length,
			waiting: starting.filter(
				(schedule) => schedule.cleanerWaitMinutes !== undefined,
			).length,
		},
		minutes: DEFAULT_CLEANER_WAIT_MINUTES,
		busy: save.isPending,
		apply: () =>
			save.mutate({
				projectId,
				timeZone: readerTimeZone(),
				schedules: schedules.map((summary) => {
					const schedule = plain(summary);
					return schedule.flow === flowName &&
						schedule.cleanerWaitMinutes === undefined
						? { ...schedule, cleanerWaitMinutes: DEFAULT_CLEANER_WAIT_MINUTES }
						: schedule;
				}),
			}),
	};
}
