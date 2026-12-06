import {
	type KnowledgeReadFrom,
	type KnowledgeUse,
	useHit,
} from "@nightshift/agents/knowledge";
import type { Database } from "@nightshift/db";
import type { Access } from "../access";
import type { SpaceArchive } from "../archive";
import type {
	Actor,
	CommandKnowledge,
	KnowledgeRequest,
	SessionKnowledge,
	SessionStep,
} from "../contract";
import type { SyncedDocuments } from "../documents";
import { createRunLog, knowledgeUseEvent } from "../log";
import { listFactsOfRuns } from "../read";
import type { UsageNotes } from "../usage";
import { type KnowledgeListing, type KnowledgeText, wireFiles } from "./files";
import {
	type Learnings,
	type LearningsNotifications,
	type ScopeFlows,
	wireLearnings,
} from "./learnings";
import { type KnowledgeMaps, wireMap } from "./map";
import { type PageReaders, type ReaderSecret, wireReaders } from "./readers";
import { type KnowledgeReview, wireReview } from "./review";
import {
	isMarkdown,
	type KnowledgeEvaluation,
	type KnowledgeHit,
	type KnowledgeMeaning,
	type KnowledgeMeaningStatus,
	markdownHeadings,
	setMeaning,
	wireSearch,
} from "./search";
import { type Sources, wireSources } from "./sources";
import { MAX_STEP_NOTES, wireSteps } from "./steps";
import {
	type KnowledgeFolderLocks,
	type KnowledgeTimes,
	wireSync,
} from "./sync";

export type KnowledgeHosts = {
	inStep(
		spaceId: string,
		names: readonly string[],
		options: { timeoutMs: number },
	): Promise<unknown>;
	keeps?(spaceId: string): Promise<boolean>;
};

export type Knowledge = {
	connect(hosts: KnowledgeHosts): void;
	listing(projectId: string): Promise<KnowledgeListing>;
	read(
		projectId: string,
		path: string,
		options: { maxBytes: number; from?: KnowledgeReadFrom; agent?: boolean },
	): Promise<KnowledgeText | null>;
	moved(move: {
		from: string;
		projects: Readonly<Record<string, { spaceId: string; projectId: string }>>;
	}): Promise<void>;

	search(
		projectId: string,
		query: string,
		options?: { limit?: number; agent?: boolean },
	): Promise<KnowledgeHit[]>;
	meaning(projectId: string): Promise<KnowledgeMeaningStatus>;
	setMeaning: ReturnType<typeof setMeaning>;
	evaluate(
		actor: Actor,
		request: { spaceId: string; projectId: string },
	): Promise<KnowledgeEvaluation>;

	look: PageReaders["look"];
	setReader: PageReaders["choose"];

	learnings: Learnings["ofProjects"];
	settleLearning: Learnings["settle"];
	settleNote: Learnings["settleNote"];
	tellLearning: Learnings["tell"];
	keptLearnings: Learnings["kept"];
	trialLearnings: Learnings["trial"];
	learned: Learnings["learned"];
	noteMoments: Learnings["noteMoments"];
	retiredLearnings: Learnings["retired"];
	retireNote: Learnings["retire"];
	restoreNote: Learnings["restore"];
	keepNote: Learnings["keepTrial"];
	moveNote: Learnings["move"];
	notesPerStep: number;
	setLearningMode: Learnings["setLearningMode"];
	followRuns: Learnings["followRuns"];

	review: KnowledgeReview["review"];
	questions: KnowledgeReview["questions"];
	markQuestion: KnowledgeReview["markQuestion"];
	map: KnowledgeMaps["map"];
	markNotTopic: KnowledgeMaps["markNotTopic"];
	use: KnowledgeReview["use"];
	sources: Sources["sourcesIn"];

	forCommand(
		projectId: string,
		step?: { secret?: ReaderSecret },
	): Promise<CommandKnowledge>;
	forSession(
		request: KnowledgeRequest,
		step?: SessionStep,
	): Promise<SessionKnowledge>;
	close(): void;
};

export type KnowledgeDeps = {
	db: Database;
	access: Pick<Access, "openSpace" | "mayAct">;
	dataDir: string;
	documents: SyncedDocuments;
	archive: SpaceArchive;
	folderLocks: KnowledgeFolderLocks;
	device: { id: string; name: string };
	meaning?: KnowledgeMeaning | (() => KnowledgeMeaning | null);
	pageWaitMs?: number;
	usage?: UsageNotes;
	notifications: LearningsNotifications;
	flows: ScopeFlows;
	timers?: Partial<KnowledgeTimes>;
	privateNetwork?: () => boolean;
	secret?: ReaderSecret;
};

export function wireKnowledge(deps: KnowledgeDeps): Knowledge {
	const { db, archive, device } = deps;
	const late: { hosts: KnowledgeHosts | null; stopTimers(): void } = {
		hosts: null,
		stopTimers: () => {},
	};
	const sync = wireSync({
		db,
		documents: deps.documents,
		folders: {
			folder: (projectId) => folders.folder(projectId),
			known: () => folders.known(),
			scan: (projectId) => folders.scan(projectId),
		},
		archive,
		locks: deps.folderLocks,
		deviceId: device.id,
		hosts: {
			inStep: async (spaceId, names, options) =>
				late.hosts?.inStep(spaceId, names, options),
		},
		listener: { reconciled: (change) => learnings.reconciled(change) },
		...(deps.usage ? { usage: deps.usage } : {}),
	});
	const { documents, status, reconciler } = sync;
	const search = wireSearch({
		dataDir: deps.dataDir,
		changes: sync.watches.reader(),
		folders: {
			scan: (projectId) => folders.scan(projectId),
			folder: (projectId) => folders.folder(projectId),
		},
		...(deps.meaning ? { meaning: deps.meaning } : {}),
		meaningOn: async (projectId) =>
			(await documents.open(projectId)).meaningOn(),
	});
	const learnings = wireLearnings({
		access: deps.access,
		db,
		folders: { folder: (projectId) => folders.folder(projectId) },
		documents,
		archive,
		status,
		holds: reconciler,
		notifications: deps.notifications,
		flows: deps.flows,
		closeNotes: search.closeNotes,
		keeper: {
			keeps: async (spaceId) => (await late.hosts?.keeps?.(spaceId)) ?? false,
		},
	});
	const files = wireFiles({
		dataDir: deps.dataDir,
		deviceId: device.id,
		...(deps.pageWaitMs !== undefined ? { pageWaitMs: deps.pageWaitMs } : {}),
		documents,
		status,
		archive,
		notes: learnings,
		sync: reconciler,
		markdown: { isMarkdown, headings: markdownHeadings },
	});
	const { folders, reader } = files;
	const readers = wireReaders({
		access: deps.access,
		dataDir: deps.dataDir,
		documents,
		rules: () => ({ privateNetwork: deps.privateNetwork?.() ?? true }),
		...(deps.secret ? { secret: deps.secret } : {}),
	});
	const steps = wireSteps({
		folders,
		files,
		reconciler,
		reader,
		search,
		learnings,
		records: {
			records: (projectId) => learnings.noteRecords({ projectId }),
		},
		readers,
	});
	const log = createRunLog(db, {
		walkerId: device.id,
		dataDir: deps.dataDir,
		facts: listFactsOfRuns(),
	});
	async function logged(projectId: string, use: KnowledgeUse): Promise<void> {
		await log
			.append(knowledgeUseEvent(projectId, use, "mcp"))
			.catch((error) => {
				console.warn("A use of the knowledge was not logged:", error);
			});
	}
	const sources = wireSources({
		access: deps.access,
		files: reader,
		reconciler,
		readers,
		device: deps.device,
	});
	const review = wireReview({
		access: deps.access,
		db,
		folders,
		holds: reconciler,
		files: reader,
		sources,
		learnings,
	});
	const map = wireMap({
		access: deps.access,
		folders,
		documents,
		index: search,
		learnings,
		asked: review,
		holds: reconciler,
	});

	return {
		connect(runtime) {
			late.hosts = runtime;
			late.stopTimers();
			late.stopTimers = sync.startTimers({
				...(runtime.keeps ? { keeps: runtime.keeps.bind(runtime) } : {}),
				...(deps.timers ? { times: deps.timers } : {}),
			});
		},
		listing: reader.listing,
		async read(projectId, path, { maxBytes, from, agent }) {
			const file = await reader.read(projectId, path, maxBytes, from);
			if (agent) {
				await logged(projectId, {
					kind: "read",
					path: file?.path ?? path.trim(),
					found: file !== null,
					...(from ? { from } : {}),
				});
			}
			return file;
		},
		async moved(move) {
			for (const [projectId, to] of Object.entries(move.projects)) {
				await reconciler.move({ from: { spaceId: move.from, projectId }, to });
				if (to.projectId === projectId) continue;
				await search.refresh(projectId).catch(() => {});
				search.refresh(to.projectId).catch(() => {});
			}
			for (const to of Object.values(move.projects)) {
				reconciler.reconcile(to.projectId).catch(() => {});
			}
		},
		async search(projectId, query, options = {}) {
			const { limit, agent } = options;
			const hits = await search.search(
				projectId,
				query,
				limit !== undefined ? { limit } : {},
			);
			if (agent) {
				await logged(projectId, {
					kind: "search",
					query: query.trim(),
					hits: hits.map(useHit),
				});
			}
			return hits;
		},
		meaning: search.meaning,
		setMeaning: setMeaning({
			access: deps.access,
			documents,
			meaning: search.meaning,
		}),
		async evaluate(actor, request) {
			return search.evaluate(
				request.projectId,
				await review.questionSet(actor, request),
			);
		},
		look: readers.look,
		setReader: readers.choose,
		learnings: learnings.ofProjects,
		settleLearning: learnings.settle,
		settleNote: learnings.settleNote,
		tellLearning: learnings.tell,
		keptLearnings: learnings.kept,
		trialLearnings: learnings.trial,
		learned: learnings.learned,
		noteMoments: learnings.noteMoments,
		retiredLearnings: learnings.retired,
		retireNote: learnings.retire,
		restoreNote: learnings.restore,
		keepNote: learnings.keepTrial,
		moveNote: learnings.move,
		notesPerStep: MAX_STEP_NOTES,
		setLearningMode: learnings.setLearningMode,
		followRuns: learnings.followRuns,
		review: review.review,
		questions: review.questions,
		markQuestion: review.markQuestion,
		map: map.map,
		markNotTopic: map.markNotTopic,
		use: review.use,
		sources: sources.sourcesIn,
		forCommand: steps.forCommand,
		forSession: steps.forSession,
		close() {
			late.stopTimers();
			search.close();
			sync.watches.close();
			readers.close().catch(() => {});
		},
	};
}
