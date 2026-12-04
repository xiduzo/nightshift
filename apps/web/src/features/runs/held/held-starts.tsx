import { Button } from "@nightshift/ui/components/button";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { LeafIcon, PlayIcon } from "lucide-react";
import { toastFailure } from "@/shared/failure";
import { formatTime } from "@/shared/format";
import { runMutations, runQueries } from "../queries";

export function HeldStarts({ projectId }: { projectId: string }) {
	const navigate = useNavigate();
	const held = useQuery(runQueries.held(projectId));
	const startNow = useMutation(
		runMutations.startHeldNow({
			onSuccess: ({ runId }) =>
				void navigate({ to: "/runs/$runId", params: { runId } }),
			onError: toastFailure("Could not start"),
		}),
	);
	const remove = useMutation(
		runMutations.cancelHeld({
			onError: toastFailure("Could not remove the start"),
		}),
	);
	const starts = held.data ?? [];
	if (starts.length === 0) return null;
	return (
		<ItemGroup className="gap-2">
			{starts.map((start) => (
				<Item key={start.holdId} variant="outline" size="sm">
					<ItemMedia variant="icon">
						<LeafIcon aria-hidden="true" />
					</ItemMedia>
					<ItemContent>
						<ItemTitle>
							<span className="font-mono">{start.flowName ?? "Quick run"}</span>
							<span className="font-normal text-muted-foreground">
								Waits for a cleaner hour
							</span>
						</ItemTitle>
						<ItemDescription>
							Starts about {formatTime(start.startAt)}, at the latest{" "}
							{formatTime(start.latest)}.
						</ItemDescription>
					</ItemContent>
					<ItemActions>
						<Button
							size="sm"
							variant="ghost"
							disabled={remove.isPending}
							onClick={() => remove.mutate({ holdId: start.holdId })}
						>
							Remove
						</Button>
						<Button
							size="sm"
							variant="outline"
							disabled={startNow.isPending}
							onClick={() => startNow.mutate({ holdId: start.holdId })}
						>
							<PlayIcon data-icon="inline-start" />
							Start now
						</Button>
					</ItemActions>
				</Item>
			))}
		</ItemGroup>
	);
}
