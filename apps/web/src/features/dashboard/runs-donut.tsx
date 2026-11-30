import { cn } from "@nightshift/ui/lib/utils";
import { lazy, Suspense } from "react";

import type { RunStatusCounts } from "./run-statuses";

const RunsDonutChart = lazy(() =>
	import("./runs-donut-chart").then((m) => ({ default: m.RunsDonutChart })),
);

export function RunsDonut({
	runs,
	className,
}: {
	runs: RunStatusCounts;
	className?: string;
}) {
	return (
		<Suspense
			fallback={
				<span
					aria-hidden="true"
					className={cn("aspect-square size-4", className)}
				/>
			}
		>
			<RunsDonutChart runs={runs} className={className} />
		</Suspense>
	);
}
