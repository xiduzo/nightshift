import {
	START_AGAIN_LABEL,
	startAgainLine,
	startedAgainAs,
} from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import { Spinner } from "@nightshift/ui/components/spinner";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { RefreshCwIcon } from "lucide-react";

import { toastFailure } from "@/shared/failure";
import { runMutations, runQueries } from "../queries";

export function StartAgain({ runId }: { runId: string }) {
	const navigate = useNavigate();
	const preview = useQuery(runQueries.againPreview(runId));
	const start = useMutation(
		runMutations.startAgain({
			onSuccess: (run) =>
				void navigate({ to: "/runs/$runId", params: { runId: run.id } }),
			onError: toastFailure("Could not start the run again"),
		}),
	);
	if (!preview.data) return null;
	return (
		<div className="flex flex-col items-start gap-1.5">
			<Button
				variant="outline"
				size="sm"
				disabled={start.isPending}
				onClick={() => start.mutate({ runId })}
			>
				{start.isPending ? (
					<Spinner data-icon="inline-start" />
				) : (
					<RefreshCwIcon data-icon="inline-start" />
				)}
				{start.isPending ? "Starting…" : START_AGAIN_LABEL}
			</Button>
			<p className="text-xs text-muted-foreground">
				{startAgainLine(preview.data)}
			</p>
		</div>
	);
}

const NEWER_RUNS = 30;

export function StartedAgain({
	runId,
	projectId,
}: {
	runId: string;
	projectId: string;
}) {
	const runs = useQuery(runQueries.ofProject(projectId, NEWER_RUNS));
	const newer = startedAgainAs(runId, runs.data ?? []);
	if (!newer) return null;
	return (
		<p className="text-sm text-muted-foreground">
			A newer run started again from this run.{" "}
			<Link
				to="/runs/$runId"
				params={{ runId: newer.id }}
				className="font-medium text-foreground underline underline-offset-4"
			>
				Open the newer run
			</Link>
		</p>
	);
}
