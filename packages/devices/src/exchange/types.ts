import type {
	CopyStamp,
	FeedStep,
	HeldStartView,
	LeaseAnswer,
	LeaseTake,
	OwnDevice,
	RunCommandInput,
	SentAnswerCost,
	StartRunInput,
	TestRunRequest,
	TranscriptEntry,
} from "@nightshift/engine";
import type {
	AnswerCostsBatch,
	ArchiveRef,
	Caller,
	CommandBatch,
	KnowledgeRef,
	OfferCaps,
	PendingBatch,
	PersonalMerge,
	PersonalMergeInput,
	RunRows,
	SyncBatch,
	SyncCursors,
	WorkDelivery,
	WorkReply,
	WorkRequest,
} from "../contract";

export type HostExchange = {
	stream(
		caller: Caller,
		input: { cursors: SyncCursors },
		signal?: AbortSignal,
	): AsyncIterable<SyncBatch>;
	commands(caller: Caller, signal?: AbortSignal): AsyncIterable<CommandBatch>;
	pending(caller: Caller, signal?: AbortSignal): AsyncIterable<PendingBatch>;
	push(caller: Caller, rows: RunRows): Promise<{ events: number }>;
	answerCosts(
		caller: Caller,
		input: {
			rows: readonly SentAnswerCost[];
			cursors: Readonly<Record<string, number>>;
		},
	): Promise<AnswerCostsBatch>;
	command(
		caller: Caller,
		input: RunCommandInput & { runId: string },
	): Promise<void>;
	commandDone(
		caller: Caller,
		input: { id: string; error: string | null },
	): Promise<void>;
	leaseTake(
		caller: Caller,
		input: Omit<LeaseTake, "walkerId">,
	): Promise<Exclude<LeaseAnswer, { kind: "unreachable" }>>;
	leaseRenew(
		caller: Caller,
		input: { spaceId: string; runId: string; names: readonly string[] },
	): Promise<string[]>;
	leaseRelease(
		caller: Caller,
		input: { spaceId: string; runId: string; names?: readonly string[] },
	): Promise<void>;
	addProject(
		caller: Caller,
		input: { spaceId: string; name: string; remote: string },
	): Promise<{ projectId: string }>;
	addWithoutFolder(
		caller: Caller,
		input: { spaceId: string; name: string },
	): Promise<{ projectId: string }>;
	addClone(
		caller: Caller,
		input: { spaceId: string; projectId: string; deviceName: string },
	): Promise<void>;
	setClones(
		caller: Caller,
		input: {
			spaceId: string;
			projectIds: string[];
			deviceName: string;
			dev: boolean;
			machine?: string | undefined;
		},
	): Promise<{ added: string[]; removed: string[] }>;
	offer(
		caller: Caller,
		input: OfferCaps & {
			spaceId: string;
			profile: string;
			profileName: string;
			deviceName: string;
		},
	): Promise<void>;
	withdrawOffer(
		caller: Caller,
		input: { spaceId: string; profile: string },
	): Promise<void>;
	archivePut(
		caller: Caller,
		input: { ref: ArchiveRef; content: string; stamp?: CopyStamp },
	): Promise<void>;
	archiveGet(
		caller: Caller,
		input: { ref: ArchiveRef },
	): Promise<string | null>;
	knowledgePut(
		caller: Caller,
		input: KnowledgeRef & { content: string },
	): Promise<void>;
	knowledgeGet(caller: Caller, ref: KnowledgeRef): Promise<string | null>;
	archiveFollow(
		caller: Caller,
		input: { step: FeedStep; afterSeq: number },
		signal?: AbortSignal,
	): AsyncIterable<TranscriptEntry>;
	archiveTail(
		caller: Caller,
		input: { step: FeedStep; entries: TranscriptEntry[]; ended: boolean },
	): Promise<void>;
	work(
		caller: Caller,
		input: { running: string[] },
		signal?: AbortSignal,
	): AsyncIterable<WorkDelivery>;
	workReply(
		caller: Caller,
		input: { id: string; replies: WorkReply[]; done: boolean },
	): Promise<{ known: boolean }>;
	startRun(
		caller: Caller,
		input: StartRunInput & { spaceId: string },
	): Promise<{ runId: string }>;
	heldStarts(
		caller: Caller,
		input: { spaceId: string; projectId?: string },
	): Promise<HeldStartView[]>;
	startHeldNow(
		caller: Caller,
		input: { spaceId: string; holdId: string },
	): Promise<{ runId: string }>;
	cancelHeld(
		caller: Caller,
		input: { spaceId: string; holdId: string },
	): Promise<void>;
	startTest(
		caller: Caller,
		input: StartRunInput & {
			spaceId: string;
			flowName: string;
			test: TestRunRequest;
		},
	): Promise<{ runId: string }>;
	devices(
		caller: Caller,
		input: { spaceId: string; projectId: string },
	): Promise<OwnDevice[]>;
	call(
		caller: Caller,
		input: { deviceId: string; request: WorkRequest; stopId?: string },
		signal?: AbortSignal,
	): AsyncIterable<WorkReply>;
	stop(caller: Caller, input: { id: string }): Promise<{ known: boolean }>;
	reachable(caller: Caller, input: { deviceId: string }): Promise<boolean>;
	mergePersonal(
		caller: Caller,
		input: PersonalMergeInput,
	): Promise<PersonalMerge>;
};
