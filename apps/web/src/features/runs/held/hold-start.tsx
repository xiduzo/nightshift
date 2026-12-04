import { useRunActed } from "@nightshift/client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { orpc } from "@/shared/api";
import { CleanerWaitField, ForecastBars } from "@/shared/energy";
import { formatTime } from "@/shared/format";
import { heldStartQueries, runMutations } from "../queries";

type HourPick = { at: number; share: number; now: boolean } | null;

export function useHeldStart({
	enabled,
	stopAt,
	onStarted,
	onError,
}: {
	enabled: boolean;
	stopAt?: number;
	onStarted: () => void;
	onError?: (error: Error) => void;
}) {
	const navigate = useNavigate();
	const runActed = useRunActed({ orpc });
	const [wait, setWait] = useState("");
	const waits = enabled && wait !== "";
	const preview = useQuery({
		...heldStartQueries.preview({
			waitMinutes: Number(wait || 60),
			...(stopAt === undefined ? {} : { stopAt }),
		}),
		enabled: waits,
	});
	const waitsFor =
		waits && preview.data?.pick && !preview.data.pick.now
			? preview.data.pick.at
			: null;
	const hold = useMutation(
		runMutations.hold({
			onSuccess: (result) => {
				onStarted();
				if (result.kind === "run") {
					runActed(result.runId);
					void navigate({
						to: "/runs/$runId",
						params: { runId: result.runId },
					});
					return;
				}
				toast.success("Waits for a cleaner hour", {
					description: `Starts about ${formatTime(result.held.startAt)}. You can start it sooner from Runs.`,
				});
			},
			...(onError ? { onError } : {}),
		}),
	);
	return {
		wait,
		setWait,
		waits,
		preview: waits && preview.isSuccess ? preview.data : null,
		startLabel:
			waitsFor === null ? null : `Start about ${formatTime(waitsFor)}`,
		waitsFor,
		hold,
	};
}

export type HeldStart = ReturnType<typeof useHeldStart>;

export function HeldStartField({ id, held }: { id: string; held: HeldStart }) {
	return (
		<CleanerWaitField
			id={id}
			minutes={held.wait}
			onChange={held.setWait}
			from="now"
			{...(held.preview
				? {
						hint: waitHint(held.preview.pick),
						forecast: (
							<ForecastBars hours={held.preview.hours} picked={held.waitsFor} />
						),
					}
				: {})}
		/>
	);
}

function waitHint(pick: HourPick): string {
	if (pick === null) {
		return "No grid forecast for this computer now. The run starts now.";
	}
	if (pick.now) {
		return "This hour has the most sun and wind forecast. The run starts now.";
	}
	return `Starts about ${formatTime(pick.at)}, the hour with the most sun and wind forecast. You can start it sooner from Runs.`;
}
