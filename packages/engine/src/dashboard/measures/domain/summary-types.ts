import type {
	FlowHealthRow,
	LatestReport,
	SpaceWatch,
} from "./flow-health-types";
import type { NightRange, TopRows } from "./measure-types";
import type { RunIn } from "./runs";

export type FlowReport = LatestReport & {
	key: string;
	group: string;
	title: string;
};

export type NightsRange = {
	nights: NightRange;
	reports: TopRows<FlowReport>;
	flows: TopRows<FlowHealthRow> | null;
};

export type NightOutput<Run extends RunIn = RunIn> = {
	latest: (Run & { group: string })[];
};

export type DashboardSummaryOf<Run extends RunIn> = {
	nights: NightsRange[];
	lastNight: NightOutput<Run> | null;
	flowHealth: TopRows<FlowHealthRow> | null;
	watch: SpaceWatch;
};
