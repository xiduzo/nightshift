import { messageOf } from "@nightshift/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Play, Trash2 } from "lucide-react-native";
import { memo } from "react";
import { Alert } from "react-native";

import { useSignedIn } from "@/features/access";
import type { RowAction } from "@/shared/native-list";
import { openRun } from "../open-run";
import type { WaitingLine as Line } from "./agenda";
import { AgendaLine } from "./agenda-line";

const BLUE = "#2563eb";
const RED = "#dc2626";
const START_ICON = { sf: "play.fill", lucide: Play } as const;
const REMOVE_ICON = { sf: "trash", lucide: Trash2 } as const;

export const WaitingLine = memo(function WaitingLine({ line }: { line: Line }) {
	const { host } = useSignedIn();
	const queryClient = useQueryClient();
	const refresh = () =>
		queryClient.invalidateQueries({ queryKey: host.orpc.runs.held.key() });
	const fail = (title: string) => (error: Error) =>
		Alert.alert(title, messageOf(error));
	const startNow = useMutation(
		host.orpc.runs.startHeldNow.mutationOptions({
			onSuccess: ({ runId }) => {
				void refresh();
				openRun(runId);
			},
			onError: fail("Could not start"),
		}),
	);
	const remove = useMutation(
		host.orpc.runs.cancelHeld.mutationOptions({
			onSuccess: () => void refresh(),
			onError: fail("Could not remove the start"),
		}),
	);
	const busy = startNow.isPending || remove.isPending;
	const actions: RowAction[] = busy
		? []
		: [
				{
					label: "Start now",
					icon: START_ICON,
					color: BLUE,
					edge: "leading",
					onPress: () => startNow.mutate({ holdId: line.holdId }),
				},
				{
					label: "Remove",
					icon: REMOVE_ICON,
					color: RED,
					onPress: () =>
						Alert.alert(
							`Remove the start of ${line.title}?`,
							"No run starts from it.",
							[
								{ text: "Cancel", style: "cancel" },
								{
									text: "Remove",
									style: "destructive",
									onPress: () => remove.mutate({ holdId: line.holdId }),
								},
							],
						),
				},
			];
	return (
		<AgendaLine
			at={line.at}
			title={line.title}
			caption={startNow.isPending ? "Starting the run…" : line.caption}
			rail="quiet"
			actions={actions}
		/>
	);
});
