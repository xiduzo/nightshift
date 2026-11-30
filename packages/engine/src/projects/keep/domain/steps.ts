import { Refusal } from "@nightshift/refusal";
import type { RowBatch } from "../../../contract";
import {
	type CloneRecord,
	type DocumentClone,
	HOSTED_ELSEWHERE,
	type ListedProject,
	type Project,
	type ProjectRecord,
	toProject,
} from "./project";

type EntryChange = { name?: string; remote?: string | null; removed?: boolean };

export async function defineProject(
	define: (row: ProjectRecord, change: EntryChange) => Promise<boolean>,
	row: ProjectRecord,
	change: EntryChange,
): Promise<void> {
	if (!(await define(row, change))) {
		throw new Refusal("conflict", HOSTED_ELSEWHERE);
	}
}

type ClonePlace = {
	spaceId: string;
	projectId: string;
	deviceId: string;
};

type RecordCloneSteps = {
	names(deviceIds: readonly string[]): Promise<Map<string, string>>;
	recordCloneHere(spaceId: string, clone: CloneRecord): Promise<boolean>;
	relay:
		| { addClone(input: { spaceId: string } & CloneRecord): Promise<void> }
		| undefined;
};

export async function recordCloneHere(
	steps: RecordCloneSteps,
	place: ClonePlace,
): Promise<void> {
	const { spaceId, projectId, deviceId } = place;
	const names = await steps.names([deviceId]);
	const clone = {
		projectId,
		deviceId,
		deviceName: names.get(deviceId) ?? deviceId,
	};
	if (await steps.recordCloneHere(spaceId, clone)) return;
	if (!steps.relay) throw new Refusal("conflict", HOSTED_ELSEWHERE);
	await steps.relay.addClone({ spaceId, ...clone });
}

export async function cloneHere(
	steps: RecordCloneSteps & {
		cloneRow(clone: ClonePlace & { path: string; moved: boolean }): RowBatch;
		append(
			fact: {
				type: "CloneAdded";
				payload: { projectId: string; deviceId: string; path: string };
			},
			before: RowBatch,
		): Promise<void>;
	},
	clone: ClonePlace & { path: string },
	moved: boolean,
): Promise<void> {
	await recordCloneHere(steps, clone);
	const { projectId, deviceId, path } = clone;
	await steps.append(
		{ type: "CloneAdded", payload: { projectId, deviceId, path } },
		steps.cloneRow({ ...clone, moved }),
	);
}

export async function createProject(
	steps: {
		create(
			spaceId: string,
			projectId: string,
			entry: { name: string; remote: string | null; folder: boolean },
		): Promise<boolean>;
		row(projectId: string): Promise<ProjectRecord | null>;
	},
	request: {
		spaceId: string;
		projectId: string;
		entry: { name: string; remote: string | null; folder: boolean };
		onHost: string;
	},
): Promise<ProjectRecord> {
	const { spaceId, projectId, entry } = request;
	if (!(await steps.create(spaceId, projectId, entry))) {
		throw new Refusal("conflict", request.onHost);
	}
	const row = await steps.row(projectId);
	if (!row) throw new Error("Could not add the project.");
	return row;
}

export async function asProjects(
	steps: {
		clones(
			spaceId: string,
			projectIds: readonly string[],
		): Promise<Map<string, DocumentClone[]>>;
		deviceId(): Promise<string>;
	},
	spaceId: string,
	rows: readonly ListedProject[],
): Promise<Project[]> {
	const clones = await steps.clones(
		spaceId,
		rows.map((row) => row.id),
	);
	const deviceId = await steps.deviceId();
	return rows.map((row) => toProject(row, clones.get(row.id) ?? [], deviceId));
}

export async function restoreProject<T extends ProjectRecord>(
	row: T,
	steps: {
		define(row: ProjectRecord, change: EntryChange): Promise<boolean>;
		append(fact: {
			type: "ProjectRestored";
			payload: { projectId: string };
		}): Promise<void>;
	},
): Promise<T> {
	if (row.removedAt === null) return row;
	await defineProject(steps.define, row, { removed: false });
	await steps.append({
		type: "ProjectRestored",
		payload: { projectId: row.id },
	});
	return { ...row, removedAt: null };
}
