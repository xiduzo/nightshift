import { LoaderCircleIcon, PinIcon, SkipForwardIcon } from "lucide-react";
import { outcomeLabel } from "../outcomes";
import type { SampleLine } from "../viewer";

function stripTitle(line: SampleLine): string | undefined {
	switch (line.kind) {
		case "output":
			return `${line.field}: ${line.text}`;
		case "pinned":
			return line.text === null
				? "Pinned output"
				: `Pinned output: ${line.text}`;
		case "skipped":
			return `Skipped: takes ${outcomeLabel(line.outcome)}`;
		default:
			return undefined;
	}
}

export function SampleStrip({ line }: { line: SampleLine }) {
	return (
		<div
			className="flex h-6 min-w-0 items-center gap-1.5 rounded-b-[calc(var(--radius-xl)-1px)] border-t bg-muted/50 px-2.5 text-[11px] text-muted-foreground"
			title={stripTitle(line)}
		>
			{line.kind === "pinned" ? (
				<>
					<PinIcon className="size-3 shrink-0" aria-hidden="true" />
					<span className="sr-only">Pinned output: </span>
					<span className="truncate">{line.text ?? "Pinned output"}</span>
				</>
			) : line.kind === "skipped" ? (
				<>
					<SkipForwardIcon className="size-3 shrink-0" aria-hidden="true" />
					<span className="truncate">
						Skipped · takes {outcomeLabel(line.outcome)}
					</span>
				</>
			) : line.kind === "running" ? (
				<>
					<LoaderCircleIcon
						className="size-3 shrink-0 animate-spin motion-reduce:animate-none"
						aria-hidden="true"
					/>
					Running
				</>
			) : line.kind === "absent" ? (
				<span className="truncate italic">Not in the last run</span>
			) : (
				<>
					<span className="sr-only">Last output: </span>
					<span className="truncate">{line.text}</span>
				</>
			)}
		</div>
	);
}
