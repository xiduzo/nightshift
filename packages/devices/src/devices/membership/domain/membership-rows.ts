import type { MergeState, SplitState } from "../../../contract";

export type MergeTarget = { spaceId: string; projectId: string };

export type MergeRow = {
	fromSpace: string;
	hostId: string;
	personId: string;
	state: MergeState;
	toSpace: string | null;
	projectMap: Record<string, MergeTarget>;
	personMap: Record<string, string>;
	joined: string[];
	late: {
		projectMap: Record<string, MergeTarget>;
		personMap: Record<string, string>;
	} | null;
	backup: string;
	createdAt: number;
	updatedAt: number;
};

export type PausedSchedule = { projectId: string; scheduleId: string };

export type PausedBySplit = Pick<
	SplitRow,
	"hostId" | "hostPersonId" | "fromSpace" | "paused"
>;

export type SplitRow = {
	toSpace: string;
	fromSpace: string;
	hostId: string;
	hostName: string;
	personId: string;
	hostPersonId: string;
	state: SplitState;
	projects: string[];
	runs: number;
	paused: PausedSchedule[];
	waiting: Record<string, string>;
	unpinned: number;
	backup: string;
};

export type Unfinished =
	| { step: "merge"; row: MergeRow }
	| { step: "split"; row: SplitRow };
