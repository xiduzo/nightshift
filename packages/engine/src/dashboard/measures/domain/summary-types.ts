import type { CleanerCount } from "./energy-compare";
import type {
	FlowHealthRow,
	LatestReport,
	SpaceWatch,
} from "./flow-health-types";
import type { DayRange, TopRows } from "./measure-types";
import type { RunIn } from "./runs";

export type FlowReport = LatestReport & {
	key: string;
	group: string;
	title: string;
};

export type DayRangeSummary = {
	range: DayRange;
	reports: TopRows<FlowReport>;
	flows: TopRows<FlowHealthRow> | null;
	cleaner: { now: CleanerCount | null; before: CleanerCount | null };
};

export type NightOutput<Run extends RunIn = RunIn> = {
	latest: (Run & { group: string })[];
};

export type DashboardSummaryOf<Run extends RunIn> = {
	ranges: DayRangeSummary[];
	lastNight: NightOutput<Run> | null;
	flowHealth: TopRows<FlowHealthRow> | null;
	watch: SpaceWatch;
};
