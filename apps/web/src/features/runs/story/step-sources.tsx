import { Badge } from "@nightshift/ui/components/badge";
import {
	Trace,
	TraceCollapsible,
	TraceCollapsibleContent,
	TraceCollapsibleTrigger,
	TraceDescription,
	TraceIcon,
	TraceLine,
	TraceTitle,
} from "@nightshift/ui/components/trace";
import { BookOpenIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { StepSummary } from "@/shared/api";

export type Source = NonNullable<StepSummary["sources"]>[number];

export function spotOf(source: Source): string | null {
	const parts = [
		source.section,
		source.page !== null ? `page ${source.page}` : null,
	].filter((part): part is string => part !== null && part !== "");
	return parts.length > 0 ? parts.join(", ") : null;
}

export function StepSources({ sources }: { sources: Source[] }) {
	const read = sources.filter((source) => source.read).length;
	return (
		<section aria-label="Sources">
			<Trace>
				<TraceCollapsible>
					<TraceCollapsibleTrigger>
						<TraceLine>
							<TraceIcon>
								<BookOpenIcon />
							</TraceIcon>
							<TraceTitle className="font-medium text-foreground">
								Used {sources.length}{" "}
								{sources.length === 1 ? "source" : "sources"}
							</TraceTitle>
							<TraceDescription className="tabular-nums">
								{read === 1 ? "1 read" : `${read} read`}
							</TraceDescription>
						</TraceLine>
					</TraceCollapsibleTrigger>
					<TraceCollapsibleContent>
						<SourceList sources={sources} />
					</TraceCollapsibleContent>
				</TraceCollapsible>
			</Trace>
		</section>
	);
}

export function SourceList({
	sources,
	note,
}: {
	sources: Source[];
	note?: (source: Source) => ReactNode;
}) {
	return (
		<ul className="flex flex-col gap-2">
			{sources.map((source) => {
				const spot = spotOf(source);
				return (
					<li key={source.path} className="flex flex-col gap-0.5">
						<span className="flex flex-wrap items-center gap-2">
							<span className="font-mono text-xs break-all text-foreground">
								{source.path}
							</span>
							<Badge variant={source.read ? "secondary" : "outline"}>
								{source.read ? "Read" : "Found"}
							</Badge>
						</span>
						{spot ? (
							<span className="text-xs text-muted-foreground">{spot}</span>
						) : null}
						{note?.(source)}
					</li>
				);
			})}
		</ul>
	);
}
