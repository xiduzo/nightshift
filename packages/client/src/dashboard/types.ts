import type { ApiInputs, ApiOutputs } from "../api";

export type DashboardSummary = ApiOutputs["dashboard"]["summary"];
export type NightsRange = DashboardSummary["nights"][number];
export type NightRange = NightsRange["nights"];
export type FlowReport = NonNullable<NightsRange["reports"]>["rows"][number];
export type FlowHealthRow = NonNullable<
	DashboardSummary["flowHealth"]
>["rows"][number];
export type Spread = NonNullable<FlowHealthRow["cost"]>;

export type DashboardInput = Omit<
	NonNullable<ApiInputs["dashboard"]["summary"]>,
	"timeZone"
>;

export type SpaceSpend = ApiOutputs["dashboard"]["spend"];
export type SpendDays = SpaceSpend["ranges"][number];
export type SpendFlow = SpendDays["flows"][number];
export type SpendSaving = SpendDays["savings"][number];

export type FlowChanges = ApiOutputs["dashboard"]["changes"];
export type FlowChange = FlowChanges["changes"][number];
export type ChangeComparison = FlowChanges["days"];
export type ChangeMeasure = ChangeComparison["before"];
export type ChangeVerdict = ChangeComparison["verdict"];
export type ChangeTrend = ChangeComparison["trends"]["finished"];
export type FlowMove = FlowChanges["moves"][number];
