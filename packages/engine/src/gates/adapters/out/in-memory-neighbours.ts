import type { AnswerFile } from "@nightshift/flows";
import { inMemoryAccess } from "../../../access/adapters/out/in-memory-access";
import {
	runRecord,
	THIS_COMPUTER,
} from "../../../access/adapters/out/in-memory-run-records";
import type { RunRecord } from "../../../access/application/open-run";
import { askAnswerProblem } from "../../../graph";
import { foldRun, type RunState } from "../../../log";
import { type AnsweredGate, inboxOrder, type OpenGate } from "../../../read";
import { inMemoryRunFacts } from "../../../runs/walk/adapters/out/in-memory-run-facts";
import { inMemoryTurns } from "../../../runs/walk/adapters/out/in-memory-turns";
import { inMemoryWalkers } from "../../../runs/walk/adapters/out/in-memory-walkers";
import type { AnswerFiles, GateLists } from "../../application/ports";
import { inMemoryMemberSpaces } from "./in-memory-member-spaces";

export function inMemoryGateLists() {
	const open = new Map<string, OpenGate[]>();
	const answered = new Map<string, AnsweredGate[]>();
	const twin = {
		asked: [] as string[],
		setOpen(spaceId: string, gates: OpenGate[]) {
			open.set(spaceId, gates);
		},
		setAnswered(spaceId: string, gates: AnsweredGate[]) {
			answered.set(spaceId, gates);
		},
		async open(spaceId: string) {
			twin.asked.push(spaceId);
			return open.get(spaceId) ?? [];
		},
		async answered(spaceId: string, since: number) {
			twin.asked.push(spaceId);
			return (answered.get(spaceId) ?? []).filter((g) => g.closedAt > since);
		},
	};
	return twin satisfies GateLists;
}

export function inMemoryAnswerFiles() {
	const twin = {
		saved: [] as {
			runId: string;
			stepId: string;
			files: readonly AnswerFile[];
		}[],
		async save(answer: {
			runId: string;
			stepId: string;
			files: readonly AnswerFile[];
		}) {
			twin.saved.push(answer);
		},
	};
	return twin satisfies AnswerFiles;
}

export const SPACE = "space-1";
export const ADA = { personId: "person-ada", door: "session" as const };
export const VIC = { personId: "person-vic", door: "session" as const };
export const FAR = "device-far";

export function stateOf(fields: Partial<RunState>): RunState {
	return { ...foldRun([]), ...fields };
}

export function openGate(
	spaceId: string,
	runId: string,
	openedAt: number,
	stepId = `step-${runId}`,
): OpenGate {
	return {
		spaceId,
		runId,
		runTitle: `Run ${runId}`,
		flowName: null,
		projectId: `project-${runId}`,
		projectName: "Project",
		stepId,
		nodeId: "ship",
		question: "Ship it?",
		choices: [{ name: "yes" }, { name: "no" }],
		urgency: "today",
		brief: {
			urgencyBy: "default",
			situation: null,
			background: [],
			recommendation: null,
			byModel: [],
		},
		lockScreen: false,
		openedAt,
		deadline: null,
		form: null,
		walker: { id: "device", name: "test", thisDevice: true },
		answerPending: false,
		answerDropped: null,
		branchesWork: false,
	};
}

export function inMemoryGatePorts(
	options: { reachable?: boolean; now?: number } = {},
) {
	const access = inMemoryAccess(THIS_COMPUTER);
	access.members.join(SPACE, ADA.personId, "member");
	access.members.join(SPACE, VIC.personId, "viewer");
	const states = new Map<string, RunState>();
	const twin = inMemoryRunFacts(THIS_COMPUTER);
	const facts = {
		...twin,
		state: async (runId: string) => states.get(runId) ?? twin.state(runId),
	};
	const turns = inMemoryTurns();
	let at = options.now ?? 0;
	return {
		...access,
		facts,
		turns,
		walkers: inMemoryWalkers(options),
		gates: inMemoryGateLists(),
		files: inMemoryAnswerFiles(),
		spaces: inMemoryMemberSpaces(),
		askProblem: askAnswerProblem,
		inboxOrder,
		now: () => at,
		setNow(next: number) {
			at = next;
		},
		put(
			run: Pick<RunRecord, "id"> & Partial<RunRecord>,
			state: RunState = stateOf({ status: "waiting" }),
			active = false,
		): RunRecord {
			const row = runRecord({ spaceId: SPACE, ...run });
			access.runs.add(row);
			states.set(row.id, state);
			turns.set(row.id, { row, runState: state, active });
			return row;
		},
	};
}

export type InMemoryGatePorts = ReturnType<typeof inMemoryGatePorts>;
