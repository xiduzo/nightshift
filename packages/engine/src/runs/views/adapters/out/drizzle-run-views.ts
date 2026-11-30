import type { Database } from "@nightshift/db";
import { event, project, run } from "@nightshift/db/schema";
import { asDate, now } from "@nightshift/time";
import { and, desc, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
import {
	type Derive,
	foldRun,
	type RunBus,
	type RunLog,
	type RunRow,
	type TranscriptEntry,
} from "../../../../log";
import {
	deriveSteps,
	namesOf,
	type PendingCommand,
	type RunPage,
	type RunSummary,
	type RunWalker,
	runDeviceId,
	runFacts,
	runTrace,
	toSummary,
} from "../../../../read";
import type { RunViews } from "../../application/ports";
import {
	answeredFacts,
	answeredGatesOf,
	countProjectRuns,
	type DeviceNamer,
	devicesOfRun,
	type HarnessOf,
	knownStatus,
	openGate,
	openGatesOf,
	type ProjectRunsRead,
	runHereOf,
	stepOf,
	toRunDetail,
	toStepDetail,
	walkerOf,
} from "./run-pages";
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

const LAST_ACTIVITY = sql<number>`coalesce((select ${event.at} from ${event} where ${event.runId} = ${run.id} and ${event.type} <> 'Scored' order by ${event.seq} desc limit 1), ${run.createdAt})`;

export function drizzleRunViews(deps: DrizzleRunViewsDeps): RunViews {
	const { db, log } = deps;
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
		const { cursor, statuses } = page;
		const limit = statuses ? undefined : page.limit;
		const byActivity = page.order === "activity";
		const after = !cursor
			? undefined
			: byActivity
				? sql`(${LAST_ACTIVITY}, ${run.id}) < (${cursor.lastActivityAt ?? cursor.createdAt}, ${cursor.id})`
				: or(
						lt(run.createdAt, asDate(cursor.createdAt)),
						and(
							eq(run.createdAt, asDate(cursor.createdAt)),
							lt(run.id, cursor.id),
						),
					);
		const query = db
			.select()
			.from(run)
			.where(
				and(
					eq(run.spaceId, spaceId),
					projectId ? eq(run.projectId, projectId) : undefined,
					after,
				),
			)
			.orderBy(desc(byActivity ? LAST_ACTIVITY : run.createdAt), desc(run.id));
		const read = await (limit === undefined ? query : query.limit(limit));
		const facts = await log.derive(
			read.map((r) => r.id),
			runFacts,
		);
		const rows = statuses
			? read
					.filter((r) => {
						const status = facts.get(r.id)?.status;
						return status !== undefined && statuses.includes(status);
					})
					.slice(0, page.limit)
			: read;
		const deviceOf = await namer(
			spaceId,
			rows.flatMap((r) => [r.walkerId, runDeviceId(r)]),
		);
		const names = await namesOf(
			db,
			rows.map((r) => r.startedBy),
			memberIn(spaceId),
		);
		return rows.map((row) =>
			toSummary(
				row,
				facts.get(row.id) ?? runFacts(foldRun([])),
				names,
				deviceOf(row.walkerId),
				deviceOf(runDeviceId(row)),
			),
		);
	}

	async function projectRuns(
		spaceId: string,
		read: ProjectRunsRead = { now: now(), timeZone: "UTC" },
	) {
		const rows = await db
			.select({
				id: run.id,
				projectId: run.projectId,
				title: run.title,
				createdAt: run.createdAt,
			})
			.from(run)
			.where(eq(run.spaceId, spaceId))
			.orderBy(desc(run.createdAt), desc(run.id));
		const facts = await log.derive(
			rows.map((r) => r.id),
			runFacts,
		);
		return countProjectRuns(rows, facts, read);
	}

	async function getRun(row: RunRow) {
		const runId = row.id;
		const state = await log.state(runId);
		const facts = await one(runId, runFacts);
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

	function runsOfProjects(spaceId: string, since?: number) {
		return db
			.select({ run, projectName: project.name })
			.from(run)
			.innerJoin(project, eq(run.projectId, project.id))
			.where(
				and(
					eq(run.spaceId, spaceId),
					isNull(project.removedAt),
					since === undefined ? undefined : gte(run.createdAt, asDate(since)),
				),
			);
	}

	async function listGates(spaceId: string) {
		const rows = await runsOfProjects(spaceId);
		const facts = await log.derive(
			rows.map((r) => r.run.id),
			runFacts,
		);
		const open = await log.derive(
			rows
				.map((r) => r.run.id)
				.filter((id) => facts.get(id)?.status === "waiting"),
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
		const rows = await runsOfProjects(spaceId, since);
		const derived = await log.derive(
			rows.map((r) => r.run.id),
			answeredFacts,
		);
		return answeredGatesOf(rows, derived, since);
	}

	return {
		listRuns,
		projectRuns,
		getRun,
		getStep,
		stepTranscript: (row, stepId, signal) =>
			savedTranscript(watching, row, stepId, signal),
		runStatus: (runId) => one(runId, knownStatus),
		runHere,
		trace: (runId) => one(runId, runTrace),
		listGates,
		listAnsweredGates,
		watch: (row, signal, afterSeq) => watchRun(watching, row, signal, afterSeq),
	};
}
