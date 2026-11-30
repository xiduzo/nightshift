import { type RunNow, useRunActed } from "@nightshift/client";
import {
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
} from "@nightshift/ui/components/dropdown-menu";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRightLeftIcon, MonitorIcon } from "lucide-react";
import { toast } from "sonner";
import type { RunDetail } from "@/shared/api";
import { orpc } from "@/shared/api";
import { toastFailure } from "@/shared/failure";
import { runMutations, runQueries } from "../queries";
import { ActionText } from "./action-text";

export function useMoveRun(run: RunDetail, now: RunNow) {
	const runActed = useRunActed({ orpc });
	const moveTargets = useQuery({
		...runQueries.moveTargets(run.id),
		meta: { quietErrors: true },
	});
	const targets = moveTargets.data ?? [];
	const move = useMutation(
		runMutations.move({
			onSuccess: (_, input) => {
				const to = targets.find((d) => d.deviceId === input.deviceId);
				toast.success(`${to?.name ?? "The device"} continues the run.`);
				runActed(input.runId);
			},
			onError: toastFailure("Could not move"),
		}),
	);
	return {
		offered: targets.length > 0 && (now.allows.move || !now.ended),
		targets,
		blocked: now.whyNot.move,
		pending: move.isPending,
		moveTo: (deviceId: string) => move.mutate({ runId: run.id, deviceId }),
	};
}

export function MoveSubmenu({ move }: { move: ReturnType<typeof useMoveRun> }) {
	return (
		<DropdownMenuSub>
			<DropdownMenuSubTrigger
				disabled={move.blocked !== null}
				className="data-disabled:pointer-events-none data-disabled:opacity-50"
			>
				<ArrowRightLeftIcon />
				<ActionText label="Move to…" hint={move.blocked} />
			</DropdownMenuSubTrigger>
			<DropdownMenuSubContent className="w-64">
				<DropdownMenuGroup>
					<DropdownMenuLabel>Continue the run on</DropdownMenuLabel>
					{move.targets.map((d) => (
						<DropdownMenuItem
							key={d.deviceId}
							onClick={() => move.moveTo(d.deviceId)}
						>
							<MonitorIcon />
							{d.thisDevice ? `${d.name} (this computer)` : d.name}
						</DropdownMenuItem>
					))}
				</DropdownMenuGroup>
			</DropdownMenuSubContent>
		</DropdownMenuSub>
	);
}
