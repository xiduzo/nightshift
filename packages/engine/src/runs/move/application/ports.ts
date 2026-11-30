import type { OwnDevice, PersonActor } from "../../../contract";
import type { LoggedEvent, RunRow } from "../../../log";

export type MoveDevices = {
	target(
		run: RunRow,
		person: PersonActor,
		deviceId: string,
	): Promise<{ id: string; name: string } | null>;
	capabilities(
		target: { id: string; name: string },
		run: RunRow,
	): Promise<{ flowVersion: number; testRuns: boolean }>;
	own(
		run: Pick<RunRow, "spaceId" | "projectId">,
		person: PersonActor,
	): Promise<OwnDevice[]>;
};

export type WalkHandover = {
	keep(runId: string): Promise<void>;
	moved(event: LoggedEvent): Promise<void>;
	arriving(runId: string): Promise<boolean>;
	takeCheckpoint(run: Pick<RunRow, "id" | "spaceId">): Promise<boolean>;
	takeTranscripts(run: Pick<RunRow, "id" | "spaceId">): Promise<number>;
};
