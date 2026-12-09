import { createRunQueries, groupStatuses } from "@nightshift/client";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Platform } from "react-native";

import { useHostQueries, useKeptMark, useSignedIn } from "@/features/access";
import { useTonight } from "@/features/schedules";
import { useSpaceMenu } from "@/features/spaces";
import { useClock } from "@/shared/clock";
import { TabRootHeader } from "@/shared/header";
import { NativeList, NativeSection, NativeTextRow } from "@/shared/native-list";
import { useScreenRefresh, useWhileFocused } from "@/shared/refresh";
import {
	type Gesture,
	nowHint,
	nowLines,
	tonightHint,
	tonightLines,
	waitingHint,
	waitingLines,
} from "./agenda";
import { problemRows } from "./agenda-line";
import { RunLine } from "./run-line";
import { ScheduleLine } from "./schedule-line";
import { WaitingLine } from "./waiting-line";

const ON_ITS_WAY = groupStatuses("running");

const LIMIT = 30;

const GESTURE: Gesture = Platform.OS === "android" ? "hold" : "swipe";

export function RunsScreen() {
	const { person, host } = useSignedIn();
	const mark = useKeptMark();
	const { subscribed } = useWhileFocused();
	const now = useClock(60_000);
	const running = useQuery({
		...host.orpc.runs.list.queryOptions({
			input: { statuses: [...ON_ITS_WAY], limit: LIMIT },
		}),
		subscribed,
	});
	const runQueries = useHostQueries(createRunQueries);
	const held = useQuery({ ...runQueries.held(), subscribed });
	const tonight = useTonight(now);
	const refresh = useScreenRefresh([
		running.refetch,
		held.refetch,
		tonight.refetch,
	]);
	const spaceMenu = useSpaceMenu();

	const runs = useMemo(
		() => nowLines(running.data ?? [], now),
		[running.data, now],
	);
	const waiting = useMemo(() => waitingLines(held.data ?? []), [held.data]);
	const schedules = useMemo(
		() => tonightLines(tonight.entries, now),
		[tonight.entries, now],
	);

	return (
		<>
			<TabRootHeader
				name={person.name}
				mark={mark}
				right={spaceMenu ? [spaceMenu] : []}
			/>
			<NativeList onRefresh={refresh}>
				<NativeSection
					title="Now"
					footer={nowHint(runs.length, LIMIT, GESTURE)}
				>
					{running.isPending ? (
						<NativeTextRow text="Loading…" secondary />
					) : running.isError && running.data === undefined ? (
						problemRows({
							title: "The runs did not load",
							message: running.error.message,
							onRetry: () => void running.refetch(),
						})
					) : runs.length > 0 ? (
						runs.map((line) => <RunLine key={line.key} line={line} />)
					) : (
						<NativeTextRow text="Nothing runs right now" secondary />
					)}
				</NativeSection>

				{waiting.length > 0 ? (
					<NativeSection title="Waiting" footer={waitingHint(GESTURE)}>
						{waiting.map((line) => (
							<WaitingLine key={line.key} line={line} />
						))}
					</NativeSection>
				) : null}

				<NativeSection title="Tonight" footer={tonightHint(schedules, GESTURE)}>
					{schedules.length > 0 ? (
						schedules.map((line) => <ScheduleLine key={line.key} line={line} />)
					) : tonight.error ? (
						problemRows({
							title: "The schedules did not load",
							message: tonight.error.message,
							onRetry: () => void tonight.refetch(),
						})
					) : tonight.loading ? (
						<NativeTextRow text="Loading…" secondary />
					) : (
						<NativeTextRow
							text={
								tonight.any
									? "Nothing runs tonight"
									: "No schedules yet. Add one on your computer."
							}
							secondary
						/>
					)}
				</NativeSection>
			</NativeList>
		</>
	);
}
