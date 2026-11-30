import type { TestRun } from "@nightshift/client";
import {
	ToggleGroup,
	ToggleGroupItem,
} from "@nightshift/ui/components/toggle-group";
import { type ReactNode, useState } from "react";
import { CodeView } from "@/shared/code";
import { OutputSheet } from "./output-sheet";
import { useStackTrace, useTestRun } from "./parsed-output";
import { StackTraceView } from "./stack-trace";
import { TestResults } from "./test-results";

const TAIL_LINES = 200;
const TAIL_CHARS = 40_000;

export function TerminalOutput({
	output,
	command,
	contentClassName,
	testRun,
	failed = false,
}: {
	output: string;
	command: string;
	contentClassName?: string;
	testRun?: TestRun | null;
	failed?: boolean;
}) {
	const own = useTestRun(testRun === undefined ? output : undefined, true);
	const run = testRun === undefined ? own : testRun;
	const trace = useStackTrace(failed && !run ? output : undefined);

	if (output.trim() === "") {
		return <p className="text-xs">No output.</p>;
	}
	const plain = (
		<PlainOutput
			output={output}
			command={command}
			{...(contentClassName ? { contentClassName } : {})}
		/>
	);
	if (run)
		return (
			<OutputViews read="Results" plain={plain}>
				<TestResults run={run} />
			</OutputViews>
		);
	if (trace)
		return (
			<OutputViews read="Error" plain={plain}>
				<StackTraceView trace={trace} />
			</OutputViews>
		);
	return plain;
}

export function OutputViews({
	read,
	plain,
	children,
}: {
	read: string;
	plain: ReactNode;
	children: ReactNode;
}) {
	const [view, setView] = useState<"read" | "plain">("read");
	return (
		<div className="flex flex-col gap-2">
			<ToggleGroup
				variant="outline"
				size="sm"
				spacing={0}
				value={[view]}
				onValueChange={(next: string[]) => {
					const pick = next[0];
					if (pick === "read" || pick === "plain") setView(pick);
				}}
				aria-label="How to show the output"
			>
				<ToggleGroupItem value="read">{read}</ToggleGroupItem>
				<ToggleGroupItem value="plain">Output</ToggleGroupItem>
			</ToggleGroup>
			{view === "read" ? children : plain}
		</div>
	);
}

function PlainOutput({
	output,
	command,
	contentClassName,
}: {
	output: string;
	command: string;
	contentClassName?: string;
}) {
	const shown = tail(output);
	return (
		<div className="flex flex-col items-start gap-1">
			<CodeView
				code={shown}
				language="ansi"
				className="w-full"
				contentClassName={contentClassName ?? "max-h-64"}
			/>
			{shown !== output ? (
				<OutputSheet title={command} content={output} language="ansi" />
			) : null}
		</div>
	);
}

function tail(output: string): string {
	const lines = output.split("\n");
	const kept =
		lines.length > TAIL_LINES ? lines.slice(-TAIL_LINES).join("\n") : output;
	return kept.length > TAIL_CHARS ? kept.slice(-TAIL_CHARS) : kept;
}
