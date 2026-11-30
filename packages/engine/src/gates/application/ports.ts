import type { Permissions } from "@nightshift/auth";
import type { AnswerFile } from "@nightshift/flows";
import type { PersonActor } from "../../contract";
import type { AnsweredGate, OpenGate } from "../../read";

/** @filledBy engine/runs */
export type GateLists = {
	open(spaceId: string): Promise<OpenGate[]>;
	answered(spaceId: string, since: number): Promise<AnsweredGate[]>;
};

/** @filledBy engine/artifacts */
export type AnswerFiles = {
	save(answer: {
		runId: string;
		stepId: string;
		files: readonly AnswerFile[];
	}): Promise<void>;
};

export type MemberSpaces = {
	of(
		person: PersonActor,
		need: Permissions,
	): Promise<{ id: string; name: string; allowed: boolean }[]>;
};
