import { Refusal } from "@nightshift/refusal";
import { inMemoryAccess } from "../../../access/adapters/out/in-memory-access";
import type { RowBatch } from "../../../contract";
import { inMemoryFlows } from "../../../flows/store/adapters/out/in-memory-flows";
import type {
	MoveHolds,
	MoveLog,
	MoveRows,
	ProjectLookup,
	ProjectRuns,
	ProjectsMovedHook,
	Reread,
	ThisWalker,
} from "../../application/ports";
import type { MovedRuns, ProjectsMoved } from "../../domain/move";
import { entryRecords, inMemorySpaceEntries } from "./in-memory-space-entries";

export function inMemoryMoveHolds(
	steps: string[],
): MoveHolds & { held: Set<string> } {
	const held = new Set<string>();
	return {
		held,
		async unlessHeld(spaceId, work) {
			if (held.has(spaceId)) throw new Refusal("unavailable", "held");
			return work();
		},
		async holdStarts(spaceId) {
			steps.push(`hold starts ${spaceId}`);
			return () => steps.push(`release starts ${spaceId}`);
		},
		async holdSchedules() {
			steps.push("hold schedules");
			return () => steps.push("release schedules");
		},
	};
}

export function inMemoryThisWalker(
	steps: string[],
	id = "this-computer",
): ThisWalker {
	return {
		async walkerId() {
			steps.push("walker");
			return id;
		},
	};
}

function movedSchedules(steps: string[], spaces: Record<string, string>) {
	const flows = inMemoryFlows(spaces);
	return {
		...flows,
		schedules(...args: Parameters<typeof flows.schedules>) {
			steps.push(`schedules ${args[0]}`);
			return flows.schedules(...args);
		},
		saveSchedules(...args: Parameters<typeof flows.saveSchedules>) {
			steps.push(`save schedules ${args[0]}`);
			return flows.saveSchedules(...args);
		},
	};
}

export function inMemoryMoveRows(
	steps: string[],
	name: string,
): MoveRows & { asked: MovedRuns[] } {
	const asked: MovedRuns[] = [];
	const rows: MoveRows = async (runs) => {
		asked.push(runs);
		steps.push(`rows ${name} ${runs.to}`);
		return [`${name} ${runs.to}`] as unknown as RowBatch;
	};
	return Object.assign(rows, { asked });
}

export function inMemoryReread(steps: string[]): Reread {
	return {
		reread(runIds) {
			steps.push(`reread ${[...runIds].join(",")}`);
		},
	};
}

export function inMemoryProjectsMovedHook(steps: string[]) {
	const followed: ProjectsMoved[] = [];
	let fail = false;
	const hook: ProjectsMovedHook = {
		async moved(move) {
			steps.push(`moved ${move.from}`);
			followed.push(move);
			if (fail) {
				fail = false;
				throw new Error("The knowledge did not move.");
			}
		},
	};
	return {
		...hook,
		followed,
		failNext() {
			fail = true;
		},
	};
}

export function inMemoryProjectLookup(steps: string[]) {
	const projects = new Map<string, string>();
	const spaces = new Set<string>();
	const lookup: ProjectLookup = {
		async find(projectId, spaceId) {
			steps.push(`find ${projectId}`);
			if (projects.get(projectId) !== spaceId) {
				throw new Refusal("not-found", "That project does not exist.");
			}
			return { id: projectId };
		},
		async refuseMove(projectId, _from, to) {
			steps.push(`refuse move ${projectId}`);
			if (!spaces.has(to)) {
				throw new Refusal("not-found", "That Space does not exist.");
			}
		},
	};
	return { ...lookup, projects, spaces };
}

export function inMemoryProjectRuns(steps: string[]) {
	const runs = new Map<string, string[]>();
	const active = new Set<string>();
	const port: ProjectRuns = {
		async runIds(projectId) {
			steps.push(`runs of ${projectId}`);
			return runs.get(projectId) ?? [];
		},
		isActive: (runId) => active.has(runId),
	};
	return { ...port, runs, active };
}

export function inMemoryMoveLog(steps: string[]): MoveLog {
	return {
		async projectMoved(move) {
			steps.push(`log moved ${move.projectId} ${move.from} ${move.to}`);
		},
	};
}

export function inMemorySpaceMovePorts() {
	const access = inMemoryAccess();
	const steps: string[] = [];
	const entries = entryRecords();
	const spaceEntries = inMemorySpaceEntries(entries);
	const commands = inMemoryMoveRows(steps, "commands");
	return {
		access,

		steps,
		entries,
		holds: inMemoryMoveHolds(steps),
		walker: inMemoryThisWalker(steps),
		movedSchedules: movedSchedules(steps, { app: "from" }),
		spaceEntries: {
			...spaceEntries,
			async move(move: Parameters<typeof spaceEntries.move>[0]) {
				steps.push("documents");
				return spaceEntries.move(move);
			},
		},
		commands,
		moveRows: [commands] as MoveRows[],
		reread: inMemoryReread(steps),
		projectsMoved: inMemoryProjectsMovedHook(steps),
		projectLookup: inMemoryProjectLookup(steps),
		projectRuns: inMemoryProjectRuns(steps),
		moveLog: inMemoryMoveLog(steps),
	};
}
