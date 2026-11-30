import {
	agoLabel,
	createDeviceQueries,
	now as timeNow,
} from "@nightshift/client";
import { Skeleton } from "@nightshift/ui-native/components/ui/skeleton";
import { useQuery } from "@tanstack/react-query";
import { Laptop, Server } from "lucide-react-native";

import { useHostQueries } from "@/features/access";
import { OfflineHelp, useTonight } from "@/features/schedules";
import { useClock } from "@/shared/clock";
import { EmptyState } from "@/shared/empty";
import { ErrorAlert } from "@/shared/feedback";
import { ListGroup, ListRow } from "@/shared/list";
import { Screen } from "@/shared/page";
import { useWhileFocused } from "@/shared/refresh";
import { type Computer, computersOf, onlineSummary } from "./computers";

export function ComputersScreen() {
	const tonight = useTonight(useClock(60_000));
	const devices = useHostQueries(createDeviceQueries);
	const overview = useQuery({
		...devices.overviewLive(),
		...useWhileFocused(),
	});
	const computers = overview.data
		? computersOf(overview.data, !overview.isRefetchError)
		: undefined;
	const now = overview.dataUpdatedAt || timeNow();

	return (
		<Screen
			onRefresh={() => Promise.all([overview.refetch(), tonight.refetch()])}
			summary={
				computers && computers.length > 0
					? onlineSummary(computers)
					: "A flow runs on a computer that is online."
			}
		>
			{computers ? (
				computers.length === 0 ? (
					<EmptyState
						icon={Laptop}
						title="No computer yet"
						description="To run flows on a computer, open Devices in Night Shift on it and choose Join a Host."
					/>
				) : (
					<>
						<ListGroup>
							{computers.map((computer) => (
								<ComputerRow key={computer.id} computer={computer} now={now} />
							))}
						</ListGroup>
						<OfflineHelp tonight={tonight} />
					</>
				)
			) : overview.isError ? (
				<ErrorAlert
					title="Your computers did not load"
					message={overview.error.message}
					fix="Check that this phone is online, then try again."
					onRetry={() => void overview.refetch()}
				/>
			) : (
				<Skeleton className="h-32 w-full rounded-xl" />
			)}
		</Screen>
	);
}

function ComputerRow({ computer, now }: { computer: Computer; now: number }) {
	const seen = computer.isHost
		? "The Host this phone uses"
		: computer.online
			? null
			: computer.lastSeenAt
				? `Last seen ${agoLabel(computer.lastSeenAt, now)}`
				: "Not connected yet";
	return (
		<ListRow
			icon={computer.isHost ? Server : Laptop}
			tone={computer.online ? "finished" : "neutral"}
			title={computer.name}
			caption={[
				computer.online
					? { text: "Online", tone: "finished" }
					: { text: "Offline" },
				computer.system,
			]}
			detail={seen ?? undefined}
		/>
	);
}
