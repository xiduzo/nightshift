import type { Database } from "@nightshift/db";
import {
	event,
	project,
	run,
	runFacts as storedFacts,
} from "@nightshift/db/schema";
import { asDate, now } from "@nightshift/time";
import {
	and,
	asc,
	desc,
	eq,
	gte,
	inArray,
	isNull,
	lt,
	or,
	sql,
} from "drizzle-orm";
import type {
	Derive,
	RunBus,
	RunLog,
	RunRow,
	TranscriptEntry,
} from "../../../../log";
import {
	deriveSteps,
	flowCopiesOf,
	listedFacts,
	namesOf,
	noEventsFacts,
	type PendingCommand,
	type RunPage,
	type RunSummary,
	type RunWalker,
	runFacts,
	runTrace,
	toSummary,
} from "../../../../read";
import type { RunStatus } from "../../../../run-status";
import type { RunViews } from "../../application/ports";
import { keptAnswers } from "./kept-answers";
import { keptFacts } from "./kept-facts";
import { keptPaths } from "./kept-paths";
import {
	answeredGatesOf,
	countProjectRuns,
	type DeviceNamer,
	devicesOfRun,
	type HarnessOf,
	knownStatus,
	latestOfProjects,
	openGate,
	openGatesOf,
	type ProjectRunsRead,
	runHereOf,
	stepOf,
	toRunDetail,
	toStepDetail,
	walkerOf,
} from "./run-pages";
import { loadRunPaths } from "./run-paths";
import type { StepEntries } from "./run-transcript";
import { type RunWatchPorts, savedTranscript, watchRun } from "./run-watch";

export type DrizzleRunViewsDeps = {
	db: Database;
	log: RunLog;
	bus: RunBus;
	deviceId: string;
	harnessOf: HarnessOf;
	walkers(
		spaceId: string,
		ids: readonly string[],
	): Promise<Map<string, RunWalker>>;
	pendingCommands(
		runIds: readonly string[],
	): Promise<Map<string, PendingCommand[]>>;
	stepEntries: StepEntries;
	ownEntries(step: {
		runId: string;
		stepId: string;
	}): Promise<TranscriptEntry[]>;
	memberName?(spaceId: string, personId: string): Promise<string | null>;
};

const LAST_ACTIVITY = sql<number>`coalesce(${storedFacts.lastAt}, ${run.createdAt})`;

const LAST_SEQ = sql<number>`(select max(${event.seq}) from ${event} where ${event.runId} = ${run.id})`;

const NO_EVENTS_STATUS = noEventsFacts().status;

const STATUS = sql<RunStatus>`coalesce(${storedFacts.status}, ${NO_EVENTS_STATUS})`;

const OPEN: ReadonlySet<RunStatus> = new Set([
	"running",
	"waiting",
	"sleeping",
]);

function onlyOpen(statuses: readonly RunStatus[] | undefined) {
	return statuses !== undefined && statuses.every((status) => OPEN.has(status));
}

const SUMMARY_COLUMNS = {
	id: run.id,
	spaceId: run.spaceId,
	projectId: run.projectId,
	flowName: run.flowName,
	title: run.title,
	worktreePath: run.worktreePath,
	branch: run.branch,
	baseRef: run.baseRef,
	walkerId: run.walkerId,
	deviceId: run.deviceId,
	startedBy: run.startedBy,
	createdAt: run.createdAt,
};

async function pageOf<R extends { id: string }>(
	page: readonly { id: string }[],
	read: (ids: string[]) => Promise<R[]>,
): Promise<R[]> {
	if (page.length === 0) return [];
	const byId = new Map(
		(await read(page.map((r) => r.id))).map((r) => [r.id, r]),
	);
	return page.flatMap((r) => byId.get(r.id) ?? []);
}

const GATE_COLUMNS = {
	id: run.id,
	spaceId: run.spaceId,
	projectId: run.projectId,
	flowName: run.flowName,
	title: run.title,
	walkerId: run.walkerId,
};

export function drizzleRunViews(deps: DrizzleRunViewsDeps): RunViews {
	const { db, log } = deps;
	const factsOfRuns = keptFacts(db);
	const answersOf = keptAnswers(log);
	const pathsOf = keptPaths(db, loadRunPaths(db, log));
	const memberIn = (spaceId: string) => {
		const { memberName } = deps;
		return memberName && ((personId: string) => memberName(spaceId, personId));
	};

	async function one<T>(runId: string, fn: Derive<T>): Promise<T> {
		return (await log.derive([runId], fn)).get(runId) as T;
	}

	async function namer(
		spaceId: string,
		ids: readonly (string | null)[],
	): Promise<DeviceNamer> {
		const known = await deps.walkers(
			spaceId,
			ids.filter((id): id is string => id !== null),
		);
		return (id) => walkerOf(known, id);
	}

	const watching: RunWatchPorts = {
		log,
		bus: deps.bus,
		stepEntries: deps.stepEntries,
		ownEntries: deps.ownEntries,
		namer,
	};

	async function listRuns(
		spaceId: string,
		projectId?: string,
		page: RunPage = {},
	): Promise<RunSummary[]> {
		await log.filled();
		const { cursor, statuses, limit } = page;
		const byActivity = page.order === "activity";
		const after = !cursor
			? undefined
			: byActivity
				? sql`(${LAST_ACTIVITY}, ${run.id}) < (${cursor.lastActivityAt}, ${cursor.id})`
				: or(
						lt(run.createdAt, asDate(cursor.createdAt)),
						and(
							eq(run.createdAt, asDate(cursor.createdAt)),
							lt(run.id, cursor.id),
						),
					);
		const open = onlyOpen(statuses);
		const where = and(
			eq(run.spaceId, spaceId),
			projectId ? eq(run.projectId, projectId) : undefined,
			!statuses
				? undefined
				: open
					? inArray(storedFacts.status, [...statuses])
					: inArray(STATUS, [...statuses]),
			after,
		);
		const order = [
			desc(byActivity ? LAST_ACTIVITY : run.createdAt),
			desc(run.id),
		];
		const listed = open
			? db
					.select({ id: run.id })
					.from(storedFacts)
					.crossJoin(run)
					.where(and(eq(run.id, storedFacts.runId), where))
					.orderBy(...order)
					.$dynamic()
			: db
					.select({ id: run.id })
					.from(run)
					.leftJoin(storedFacts, eq(storedFacts.runId, run.id))
					.where(where)
					.orderBy(...order)
					.$dynamic();
		const summaries = (ids: string[]) =>
			db.select(SUMMARY_COLUMNS).from(run).where(inArray(run.id, ids));
		const rows =
			limit === undefined && !open
				? await db
						.select(SUMMARY_COLUMNS)
						.from(run)
						.leftJoin(storedFacts, eq(storedFacts.runId, run.id))
						.where(where)
						.orderBy(...order)
				: await pageOf(
						await (limit === undefined ? listed : listed.limit(limit)),
						summaries,
					);
		return summarize(spaceId, rows);
	}

	async function runSummary(spaceId: string, runId: string) {
		await log.filled();
		const rows = await db
			.select(SUMMARY_COLUMNS)
			.from(run)
			.where(and(eq(run.id, runId), eq(run.spaceId, spaceId)));
		const [summary] = await summarize(spaceId, rows);
		return summary ?? null;
	}

	async function summarize(
		spaceId: string,
		rows: Pick<typeof run.$inferSelect, keyof typeof SUMMARY_COLUMNS>[],
	): Promise<RunSummary[]> {
		const facts = await factsOfRuns(rows.map((r) => r.id));
		const spending = new Set(log.spends().map((spend) => spend.runId));
		for (const { id } of rows) {
			if (!spending.has(id)) continue;
			const row = await log.row(id);
			facts.set(
				id,
				listedFacts(await one(id, runFacts), () => flowCopiesOf(row)),
			);
		}
		const deviceOf = await namer(
			spaceId,
			rows.flatMap((r) => [r.walkerId, r.deviceId]),
		);
		const names = await namesOf(
			db,
			rows.map((r) => r.startedBy),
			memberIn(spaceId),
		);
		return rows.map((row) =>
			toSummary(
				row,
				facts.get(row.id) ?? noEventsFacts(),
				names,
				deviceOf(row.walkerId),
				deviceOf(row.deviceId),
			),
		);
	}

	async function projectRuns(
		spaceId: string,
		read: ProjectRunsRead = { now: now(), timeZone: "UTC" },
	) {
		await log.filled();
		const rows = await db
			.select({
				id: run.id,
				projectId: run.projectId,
				createdAt: run.createdAt,
				status: STATUS,
				wakeAt: storedFacts.wakeAt,
				test: storedFacts.test,
			})
			.from(run)
			.leftJoin(storedFacts, eq(storedFacts.runId, run.id))
			.where(eq(run.spaceId, spaceId))
			.orderBy(desc(run.createdAt), desc(run.id));
		const latest = latestOfProjects(rows);
		const titles =
			latest.length === 0
				? []
				: await db
						.select({ id: run.id, title: run.title })
						.from(run)
						.where(inArray(run.id, latest));
		return countProjectRuns(
			rows,
			new Map(titles.map((row) => [row.id, row.title])),
			read,
		);
	}

	async function getRun(row: RunRow) {
		const runId = row.id;
		const state = await log.state(runId);
		const facts = listedFacts(await one(runId, runFacts), () =>
			flowCopiesOf(row),
		);
		const deviceOf = await namer(row.spaceId, devicesOfRun(row, state));
		const walker = deviceOf(row.walkerId);
		return toRunDetail(
			row,
			state,
			facts,
			deps.harnessOf,
			await namesOf(db, [row.startedBy], memberIn(row.spaceId)),
			walker,
			walker.thisDevice
				? []
				: ((await deps.pendingCommands([runId])).get(runId) ?? []),
			deviceOf,
		);
	}

	async function getStep(row: RunRow, stepId: string) {
		const step = stepOf(await one(row.id, deriveSteps), stepId);
		return toStepDetail(step, await namer(row.spaceId, [step.deviceId]));
	}

	async function runHere(runId: string) {
		const [row] = await db
			.select({ walkerId: run.walkerId, deviceId: run.deviceId })
			.from(run)
			.where(eq(run.id, runId));
		if (!row) return null;
		const facts = await one(runId, runFacts);
		return runHereOf(runId, row, facts, await log.walkerId(), deps.deviceId);
	}

	async function listGates(spaceId: string) {
		await log.filled();
		const rows = await db
			.select({ run: GATE_COLUMNS, projectName: project.name })
			.from(storedFacts)
			.innerJoin(run, eq(run.id, storedFacts.runId))
			.innerJoin(project, eq(run.projectId, project.id))
			.where(
				and(
					eq(storedFacts.status, "waiting"),
					eq(sql`+${run.spaceId}`, spaceId),
					isNull(project.removedAt),
				),
			)
			.orderBy(asc(run.createdAt), asc(run.id));
		const open = await log.derive(
			rows.map((r) => r.run.id),
			openGate,
		);
		const withGate = rows.filter((r) => open.has(r.run.id));
		const walkers = await deps.walkers(
			spaceId,
			withGate.map((r) => r.run.walkerId),
		);
		const pending = await deps.pendingCommands(
			withGate
				.filter((r) => !walkerOf(walkers, r.run.walkerId).thisDevice)
				.map((r) => r.run.id),
		);
		return openGatesOf(rows, open, walkers, pending);
	}

	async function listAnsweredGates(spaceId: string, since: number) {
		const gateRuns = db
			.select({ id: event.runId })
			.from(event)
			.where(eq(event.type, "GateOpened"));
		const rows = await db
			.select({
				run: GATE_COLUMNS,
				projectName: project.name,
				lastSeq: LAST_SEQ,
			})
			.from(run)
			.innerJoin(project, eq(run.projectId, project.id))
			.where(
				and(
					eq(run.spaceId, spaceId),
					isNull(project.removedAt),
					gte(run.createdAt, asDate(since)),
					inArray(run.id, gateRuns),
				),
			);
		const answers = await answersOf(
			spaceId,
			rows.map((r) => ({ id: r.run.id, lastSeq: r.lastSeq })),
		);
		return answeredGatesOf(rows, answers, since);
	}

	return {
		listRuns,
		runSummary,
		projectRuns,
		getRun,
		runPaths: async (spaceId, runIds) => {
			await log.filled();
			return pathsOf(spaceId, runIds);
		},
		getStep,
		stepTranscript: (row, stepId, signal) =>
			savedTranscript(watching, row, stepId, signal),
		runStatus: (runId) => one(runId, knownStatus),
		runHere,
		trace: (runId, stepId) =>
			one(
				runId,
				stepId === undefined ? runTrace : (run) => runTrace(run, stepId),
			),
		listGates,
		listAnsweredGates,
		watch: (row, signal, afterSeq) => watchRun(watching, row, signal, afterSeq),
	};
}
