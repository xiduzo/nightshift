import type { FlowSources, Schedule } from "@nightshift/flows";
import type { FlowRead, FlowRevision } from "../domain/flow-json";
import type { FlowMergePlan } from "../domain/flow-merge";
import type { FlowSave } from "../domain/flow-save";
import type { OutputType, StepShapes } from "../domain/inferred";
import type { FlowNotice, NewNotice } from "../domain/notices";

export type FlowStore = {
	read(projectId: string, options?: FlowRead): Promise<FlowSources>;
	save(projectId: string, save: FlowSave): Promise<FlowSources>;
	remove(projectId: string, name: string): Promise<void>;
	keepShapes(
		projectId: string,
		keep: {
			name: string;
			node: { id: string; type: string };
			shapes: StepShapes;
			deviceId: string;
			at: number;
		},
	): Promise<boolean>;
	keepOutputTypes(
		projectId: string,
		keep: {
			name: string;
			types: readonly OutputType[];
			deviceId: string;
			at: number;
		},
	): Promise<boolean>;
	revisions(projectId: string, name: string): Promise<FlowRevision[]>;
	schedules(
		projectId: string,
	): Promise<{ schedules: Schedule[]; unreadable: number }>;
	saveSchedules(
		projectId: string,
		schedules: readonly Schedule[],
	): Promise<void>;
	notices(projectId: string): Promise<FlowNotice[]>;
	note(projectId: string, marker: string, notice: NewNotice): Promise<void>;
	dismissNotice(projectId: string, noticeId: string): Promise<void>;
	planMerge(
		source: string,
		destination: string,
		persons: Readonly<Record<string, string>>,
	): Promise<FlowMergePlan>;
	merge(
		source: string,
		destination: string,
		merge: {
			persons?: Readonly<Record<string, string>>;
			at: number;
			apart?: string;
		},
	): Promise<FlowMergePlan>;
};

/** @filledBy engine/projects */
export type ProjectSpaces = {
	spaceOf(projectId: string): Promise<string>;
};

/** @filledBy engine/wire */
export type ThisDevice = {
	id(): Promise<string>;
};

/** @filledBy engine/wire */
export type Clock = () => number;
