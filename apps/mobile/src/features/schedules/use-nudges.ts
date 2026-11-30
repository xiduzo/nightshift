import {
	createScheduleQueries,
	nudgeProblem,
	type ScheduleSummary,
	useRunActed,
	withPause,
} from "@nightshift/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";

import { useHostQueries, useSignedIn } from "@/features/access";
import { type Nudge, problemCopy } from "./schedule-words";

export function useScheduleNudges(
	projectId: string,
	schedule: ScheduleSummary,
) {
	const { host } = useSignedIn();
	const queryClient = useQueryClient();
	const scheduleQueries = useHostQueries(createScheduleQueries);
	const runActed = useRunActed(host);
	const showPause = (answer: {
		pausedUntil: number | null;
		nextAt: number | null;
	}) =>
		queryClient.setQueryData(
			scheduleQueries.list(projectId).queryKey,
			(list) => (list ? withPause(list, schedule.id, answer) : list),
		);
	const pause = useMutation(
		host.orpc.schedules.pauseTonight.mutationOptions({ onSuccess: showPause }),
	);
	const resume = useMutation(
		host.orpc.schedules.resumeTonight.mutationOptions({ onSuccess: showPause }),
	);
	const runNow = useMutation(
		host.orpc.schedules.runNow.mutationOptions({
			onSuccess: (run) => {
				runActed(run.id);
				if (router.canDismiss()) router.dismiss();
				router.push({ pathname: "/runs/[runId]", params: { runId: run.id } });
			},
		}),
	);

	const input = { projectId, scheduleId: schedule.id };
	const only = (nudge: Nudge) => {
		if (nudge !== "pause") pause.reset();
		if (nudge !== "resume") resume.reset();
		if (nudge !== "runNow") runNow.reset();
	};
	const failed: { nudge: Nudge; error: Error } | null = pause.error
		? { nudge: "pause", error: pause.error }
		: resume.error
			? { nudge: "resume", error: resume.error }
			: runNow.error
				? { nudge: "runNow", error: runNow.error }
				: null;
	const problem = failed ? nudgeProblem(failed.error) : null;

	return {
		pause: () => {
			only("pause");
			pause.mutate(input);
		},
		resume: () => {
			only("resume");
			resume.mutate(input);
		},
		runNow: () => {
			only("runNow");
			runNow.mutate(input);
		},
		pausing: pause.isPending,
		resuming: resume.isPending,
		starting: runNow.isPending,
		copy:
			failed && problem
				? problemCopy(failed.nudge, problem, failed.error.message)
				: null,
	};
}
