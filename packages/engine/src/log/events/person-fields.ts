import type { EngineEventType, EnginePayloads } from "./events";

type PersonField<T extends EngineEventType> = {
	[K in keyof EnginePayloads[T]]-?: string extends EnginePayloads[T][K]
		? K
		: never;
}[keyof EnginePayloads[T]] &
	string;

export const PERSON_FIELDS = {
	ProjectAdded: [],
	ProjectRemoved: [],
	ProjectRestored: [],
	CloneAdded: [],
	DeviceJoined: ["ownerId"],
	DeviceRevoked: [],
	DeviceOnline: [],
	DeviceOffline: [],
	MemberJoined: ["personId", "by", "invitedBy"],
	MemberRemoved: ["personId", "by"],
	MemberRoleChanged: ["personId", "by"],
	OfferMade: ["by"],
	OfferWithdrawn: ["by"],
	ProjectRenamed: [],
	ProjectMoved: [],
	RunStarted: ["startedBy"],
	WorktreeCreated: [],
	WorktreeRemoved: [],
	HandedOff: [],
	StepMoved: [],
	WalkerMoved: ["by"],
	WalkerArrived: [],
	RunResumed: [],
	StepStarted: [],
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
	ServiceStarted: [],
	ServiceStopped: [],
	WaitEnded: [],
	StopRequested: [],
	StopAfterStepRequested: [],
	StopAfterStepCancelled: [],
	RunTakenOver: ["by"],
	RunEnded: [],
	RunWarned: [],
	PullRequestOpened: [],
	Scored: [],
	ScheduleFired: [],
	ScheduleSkipped: [],
	ScheduleHeld: [],
	StartHeld: ["startedBy"],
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
	[T in EngineEventType]: readonly PersonField<T>[];
};

export function personFieldTypes(): ReadonlyMap<string, EngineEventType[]> {
	const found = new Map<string, EngineEventType[]>();
	for (const [type, fields] of Object.entries(PERSON_FIELDS)) {
		for (const field of fields) {
			found.set(field, [...(found.get(field) ?? []), type as EngineEventType]);
		}
	}
	return found;
}
