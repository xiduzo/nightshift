import { START_AGAIN_LABEL, startAgainLine } from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import { Spinner } from "@nightshift/ui/components/spinner";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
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
