import type { EngineEventType, EnginePayloads } from "../events";
import type {
	HistoryRows,
	HistoryRun,
	HistorySession,
	HistoryStep,
} from "./history-rows";

type PathField<T extends EngineEventType> = {
	[K in keyof EnginePayloads[T]]-?: string extends EnginePayloads[T][K]
		? K
		: never;
}[keyof EnginePayloads[T]] &
	string;

export const PATH_FIELDS = {
	ProjectAdded: ["repoPath"],
	ProjectRemoved: [],
	ProjectRestored: [],
	CloneAdded: ["path"],
	DeviceJoined: [],
	DeviceRevoked: [],
	DeviceOnline: [],
	DeviceOffline: [],
	MemberJoined: [],
	MemberRemoved: [],
	MemberRoleChanged: [],
	OfferMade: [],
	OfferWithdrawn: [],
	ProjectRenamed: [],
	ProjectMoved: [],
	RunStarted: [],
	WorktreeCreated: ["worktreePath"],
	WorktreeRemoved: ["worktreePath"],
	HandedOff: ["worktreePath"],
	StepMoved: [],
	WalkerMoved: [],
	WalkerArrived: [],
	RunResumed: [],
	StepStarted: ["transcriptPath", "logPath"],
	StepReopened: [],
	StepEnded: [],
	StepEnergyMeasured: [],
	VariablesSet: [],
	GateOpened: [],
	AnswerQueued: [],
	SessionStarted: [],
	HarnessSessionAssigned: [],
	SessionEnded: [],
	EdgeTaken: [],
	FlowCalled: [],
	ItemsRead: [],
	ItemStarted: [],
	ItemBlocked: [],
	ItemEnded: [],
	WaitStarted: [],
	LeaseTaken: [],
	LeaseReleased: [],
	ServiceStarted: ["cwd", "logPath"],
	ServiceStopped: [],
	WaitEnded: [],
	StopRequested: [],
	StopAfterStepRequested: [],
	StopAfterStepCancelled: [],
	RunTakenOver: [],
	RunEnded: [],
	RunWarned: [],
	PullRequestOpened: [],
	Scored: [],
	ScheduleFired: [],
	ScheduleSkipped: [],
	ScheduleHeld: [],
	StartHeld: [],
	HeldStartMoved: [],
	HeldStartEnded: [],
	KnowledgeSearched: [],
	KnowledgeRead: [],
	KnowledgeNotesGiven: [],
	KnowledgeNotesJudged: [],
	KnowledgeNoteChanged: [],
	KnowledgeTidied: [],
	WebhookReceived: [],
} as const satisfies {
	[T in EngineEventType]: readonly PathField<T>[];
};

type PathColumn<R> = {
	[K in keyof R]-?: R[K] extends string ? K : never;
}[keyof R] &
	string;

const PATH_COLUMNS = {
	runs: ["worktreePath"],
	steps: ["transcriptPath"],
	sessions: [],
} as const satisfies {
	runs: readonly PathColumn<HistoryRun>[];
	steps: readonly PathColumn<HistoryStep>[];
	sessions: readonly PathColumn<HistorySession>[];
};

function withoutColumns<R extends object>(
	row: R,
	columns: readonly string[],
): R {
	const stripped = { ...row } as Record<string, unknown>;
	for (const column of columns) stripped[column] = "";
	return stripped as R;
}

export function withoutPrivatePaths(
	rows: HistoryRows,
	keep: (walkerId: string) => boolean = () => false,
	runWalkers: ReadonlyMap<string, string> = new Map(),
): HistoryRows {
	const walkerOf = new Map([
		...runWalkers,
		...rows.runs.map((r) => [r.id, r.walkerId] as const),
	]);
	const strip = (walkerId: string | undefined) =>
		walkerId === undefined || !keep(walkerId);
	const fieldsOf = PATH_FIELDS as Partial<Record<string, readonly string[]>>;
	return {
		runs: rows.runs.map((r) =>
			strip(r.walkerId) ? withoutColumns(r, PATH_COLUMNS.runs) : r,
		),
		steps: rows.steps.map((s) =>
			strip(walkerOf.get(s.runId)) ? withoutColumns(s, PATH_COLUMNS.steps) : s,
		),
		flows: rows.flows,
		sessions: rows.sessions,
		events: rows.events.map((e) => {
			const fields = fieldsOf[e.type] ?? [];
			if (fields.length === 0 || !strip(e.walkerId)) return e;
			const payload = JSON.parse(e.payload) as Record<string, unknown>;
			let changed = false;
			for (const field of fields) {
				if (typeof payload[field] !== "string") continue;
				payload[field] = "";
				changed = true;
			}
			return changed ? { ...e, payload: JSON.stringify(payload) } : e;
		}),
	};
}
