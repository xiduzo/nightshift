import type { FlowSources } from "@nightshift/flows";
import type { NoteUse } from "../domain/doubt";

export type NoteUseLog = {
	uses(
		projectId: string,
		options: { limit: number; since?: number; runId?: string },
	): Promise<NoteUse[]>;
	firstRuns(
		projectId: string,
	): Promise<{ note: string; flow: string; at: number }[]>;
};

/** @filledBy engine/knowledge */
export type KeptFolder = {
	text(projectId: string, path: string): Promise<string | null>;
	append(projectId: string, path: string, text: string): Promise<void>;
	write(projectId: string, path: string, text: string): Promise<void>;
	remove(projectId: string, path: string): Promise<void>;
	paths(projectId: string, dir: string): Promise<string[]>;
};

/** @filledBy engine/flows */
export type ScopeFlows = {
	flows(projectId: string): Promise<FlowSources>;
};
