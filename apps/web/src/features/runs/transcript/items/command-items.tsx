import {
	Marker,
	MarkerContent,
	MarkerIcon,
} from "@nightshift/ui/components/marker";
import { CircleCheckIcon, CircleXIcon } from "lucide-react";
import { memo } from "react";
import { formatTime } from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { Terminal, TerminalOutput, type TerminalState } from "../terminal";
import type { CommandItem, ExitItem, LogItem } from "../transcript-items";

function logText(log: LogItem): string {
	return log.chunks.map((chunk) => chunk.text).join("");
}

export const CommandRun = memo(function CommandRun({
	command,
	log,
	exit,
	running,
}: {
	command: CommandItem;
	log?: LogItem;
	exit?: ExitItem;
	running: boolean;
}) {
	const state: TerminalState = exit
		? exit.exitCode === 0
			? { kind: "done" }
			: exit.exitCode === null
				? { kind: "failed" }
				: { kind: "failed", exitCode: exit.exitCode }
		: running
			? { kind: "running" }
			: { kind: "unfinished" };
	return (
		<Terminal
			command={command.command}
			state={state}
			output={log ? logText(log) : undefined}
			defaultOpen
			outputClassName="max-h-[36rem]"
		/>
	);
});

export function CommandLog({ item }: { item: LogItem }) {
	return <TerminalOutput output={logText(item)} command="Output" />;
}

export function CommandExit({ item }: { item: ExitItem }) {
	const passed = item.exitCode === 0;
	return (
		<Marker className="text-xs">
			<MarkerIcon>
				{passed ? (
					<CircleCheckIcon className="size-3.5 text-outcome-pass" />
				) : (
					<CircleXIcon className="size-3.5 text-outcome-fail" />
				)}
			</MarkerIcon>
			<MarkerContent>
				{item.exitCode === null
					? "The command ended without a result"
					: passed
						? "The command succeeded"
						: `The command failed with code ${item.exitCode}`}{" "}
				· <LocalTime at={item.at}>{formatTime(item.at)}</LocalTime>
			</MarkerContent>
		</Marker>
	);
}
