import type { ApiOutputs } from "../api";

export type ScheduleList = ApiOutputs["schedules"]["list"];
export type ScheduleSummary = ScheduleList["schedules"][number];
export type ScheduleResult = NonNullable<ScheduleSummary["last"]>;
export type ScheduleIssue = ScheduleSummary["issues"][number];
