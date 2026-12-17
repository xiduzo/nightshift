import { useRunActed } from "@nightshift/client";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogMedia,
	AlertDialogTitle,
} from "@nightshift/ui/components/alert-dialog";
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
import { useMutation } from "@tanstack/react-query";
import { HourglassIcon, LockIcon, LockOpenIcon } from "lucide-react";
import { useState } from "react";
import { orpc, type RunDetail } from "@/shared/api";
import { toastFailure } from "@/shared/failure";
import { formatRelative } from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { runMutations } from "../queries";

type RunLease = RunDetail["leases"][number];

export function RunLeases({ run }: { run: RunDetail }) {
	const [releasing, setReleasing] = useState<string | null>(null);
	const runActed = useRunActed({ orpc });
	const release = useMutation(
		runMutations.releaseLease({
			onSuccess: (_, { runId }) => runActed(runId),
			onError: toastFailure("Could not release the lease"),
		}),
	);
	if (run.leases.length === 0) return null;
	return (
		<>
			<ItemGroup aria-label="Leases" className="gap-1.5">
				{run.leases.map((lease) => (
					<LeaseRow
						key={`${lease.state}:${lease.name}`}
						lease={lease}
						pending={
							release.isPending && release.variables?.name === lease.name
						}
						onRelease={() => setReleasing(lease.name)}
					/>
				))}
			</ItemGroup>
			<AlertDialog
				open={releasing !== null}
				onOpenChange={(open) => {
					if (!open) setReleasing(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogMedia>
							<LockOpenIcon />
						</AlertDialogMedia>
						<AlertDialogTitle>Release this lease?</AlertDialogTitle>
						<AlertDialogDescription>
							Another run can take <code>{releasing}</code> at once. This run
							goes on without it, and does not take it back.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Keep it</AlertDialogCancel>
						<AlertDialogAction
							onClick={() => {
								if (releasing !== null) {
									release.mutate({ runId: run.id, name: releasing });
								}
								setReleasing(null);
							}}
						>
							Release
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

function LeaseRow({
	lease,
	pending,
	onRelease,
}: {
	lease: RunLease;
	pending: boolean;
	onRelease: () => void;
}) {
	const held = lease.state === "held";
	const since = (
		<LocalTime at={lease.since}>{formatRelative(lease.since)}</LocalTime>
	);
	return (
		<Item variant="outline" size="sm" className="bg-muted/30">
			<ItemMedia variant="icon">
				{held ? (
					<LockIcon className="text-status-waiting" />
				) : (
					<HourglassIcon className="text-status-waiting" />
				)}
			</ItemMedia>
			<ItemContent className="min-w-0">
				<ItemTitle className="w-full min-w-0">
					<span className="min-w-0 truncate">
						{held ? "Holds" : "Waits for"} {lease.name}
					</span>
				</ItemTitle>
				<ItemDescription className="text-xs">
					{held ? (
						<>
							Other runs wait until this run{" "}
							{lease.section === null
								? "ends"
								: `leaves the Section ${lease.section}`}
							.
						</>
					) : lease.holder ? (
						<>
							The run “{lease.holder.title}” holds it. This run asked {since}.
						</>
					) : (
						<>
							Waits for the computer that keeps this Space. This run asked{" "}
							{since}.
						</>
					)}
				</ItemDescription>
			</ItemContent>
			{held ? (
				<ItemActions>
					<Button
						variant="outline"
						size="sm"
						disabled={pending}
						onClick={onRelease}
					>
						Release
					</Button>
				</ItemActions>
			) : null}
		</Item>
	);
}
