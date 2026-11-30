import { createRunQueries } from "@nightshift/client";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import { useHostQueries } from "@/features/access";
import { syncFollowedRun, useFollowedRuns } from "./use-lock-screen";

export function LockScreenRuns() {
	const runs = useFollowedRuns();
	return (
		<>
			{runs.map((run) => (
				<FollowedRun key={run.runId} runId={run.runId} />
			))}
		</>
	);
}

function FollowedRun({ runId }: { runId: string }) {
	const runQueries = useHostQueries(createRunQueries);
	const run = useQuery(runQueries.get(runId));
	useEffect(() => {
		if (run.data) syncFollowedRun(runId, run.data);
	}, [runId, run.data]);
	return null;
}
