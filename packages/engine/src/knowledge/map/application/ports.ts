import type { Actor } from "../../../contract";
import type { MapQuestion } from "../domain/map";

export type NotTopicsFile = {
	read(projectId: string): Promise<string | null>;
	write(projectId: string, text: string): Promise<void>;
};

/** @filledBy engine/knowledge */
export type AskedQuestions = {
	asked(
		actor: Actor,
		request: { spaceId: string; projectId: string },
	): Promise<MapQuestion[]>;
};
