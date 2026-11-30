import type { MapQuestion } from "../domain/map";

export type NotTopicsFile = {
	read(projectId: string): Promise<string | null>;
	write(projectId: string, text: string): Promise<void>;
};

/** @filledBy engine/knowledge */
export type AskedQuestions = {
	asked(request: { projectId: string }): Promise<MapQuestion[]>;
};
