import type { Database } from "@nightshift/db";
import { event, run, step } from "@nightshift/db/schema";
import { asDate, DAY_MS, localZone, now as timeNow } from "@nightshift/time";
import { and, eq, gt, notExists } from "drizzle-orm";
import {
	createFlowDocuments,
	createSpaceDocuments,
	memberName,
} from "./documents";
import { type OpenSteps, wireEnergy } from "./energy";
import { type Engine, type EngineInternals, engineOf } from "./engine";
import type { EngineOptions } from "./engine-options";
import { createPlacement, createRunWalks } from "./graph";
import { trackHeldLeases } from "./leases";
import {
	createLandedFeed,
	createRunBus,
	createRunHistory,
	createRunLog,
} from "./log";
import { createRunFolders } from "./run-folders";
import { takenOverSecrets } from "./secrets";
import { defaultRunSettings, type RunSettings } from "./settings";
import { createSpaces } from "./space";
import { wireEngineAccess } from "./wire-access";
import { wireEngineActions } from "./wire-actions";
import { wireEngineAnswerCosts } from "./wire-answer-costs";
import { wireEngineCleanup } from "./wire-cleanup";
import { wireEngineDashboard } from "./wire-dashboard";
import { wireEngineFlows, wireEngineSpaceFlows } from "./wire-flows";
import { wireEngineGates } from "./wire-gates";
import { wireEngineHolds } from "./wire-holds";
import { wireEngineMove } from "./wire-move";
import { wireEnginePeers } from "./wire-peers";
import { wireEngineProjects } from "./wire-projects";
import { wireEngineRecovery } from "./wire-recovery";
import { wireEngineRunner } from "./wire-runner";
import { wireEngineSchedules } from "./wire-schedules";
import { wireEngineSpaceMove } from "./wire-space-move";
import { wireEngineStart } from "./wire-start";
import { wireEngineViews } from "./wire-views";
import { wireEngineWalk } from "./wire-walk";

const DEFAULT_MAX_CONCURRENT_RUNS = 2;
const DEFAULT_MAX_STEPS_PER_RUN = 500;
const DAEMON_RESUME_GRACE_MS = 5_000;
const GRID_TIMEOUT_MS = 15_000;
const METER_TICK_MS = 15_000;
const HOUR_FACT_MS = 2_000;

export function createEngine(
	options: EngineOptions,
	internals: EngineInternals = {},
): Engine {
	const minuteMs = internals.minuteMs ?? 60_000;
	const now = internals.now ?? timeNow;
	const { db, dataDir, device, directory } = options;
	const maxConcurrentRuns =
		options.maxConcurrentRuns ?? DEFAULT_MAX_CONCURRENT_RUNS;
	if (!Number.isInteger(maxConcurrentRuns) || maxConcurrentRuns < 1) {
		throw new Error("maxConcurrentRuns must be a positive integer.");
	}
	const maxStepsPerRun = options.maxStepsPerRun ?? DEFAULT_MAX_STEPS_PER_RUN;
	if (!Number.isInteger(maxStepsPerRun) || maxStepsPerRun < 1) {
		throw new Error("maxStepsPerRun must be a positive integer.");
	}
	const runSettings = (): RunSettings =>
		options.settings?.() ?? {
			...defaultRunSettings(),
			maxConcurrentRuns,
			maxStepsPerRun,
		};
	const bus = createRunBus();
	const runLog =
		internals.runLog ??
		createRunLog(db, {
			walkerId: options.walkerId || directory.selfId,
			dataDir,
		});
	const documents =
		options.spaceDocuments ?? createSpaceDocuments({ db, directory });
	const flowDocuments = options.flowDocuments ?? createFlowDocuments({ db });

	let ownerId: string | null = null;

	let settleReady: [() => void, (error: unknown) => void] = [
		() => {},
		() => {},
	];
	const peersReady = new Promise<void>((resolve, reject) => {
		settleReady = [resolve, reject];
	});
	peersReady.catch(() => {});

	const landed = createLandedFeed({ db, log: runLog });
	const history = createRunHistory({ db, dataDir, log: runLog, bus, landed });
	const walks = createRunWalks({ db, log: runLog, history });

	const runFolders = createRunFolders(dataDir);

	const peers = wireEnginePeers({
		db,
		log: runLog,
		options,
		device,
		ownerId: () => ownerId,
		ready: peersReady,
		now,
		documents,
		history,
		landed,
		walks,
		runFolders,
		projects: () => projects,
		cloneRows: () => cloneRows,
		flows: (projectId) => projectFlows.flows(projectId),
		takeOver: (runId) => move.arrive(runId),
		stop: async (runId) => recovery.stopForNightShift(runId),
	});
	const { placement: devices, relay: hosts } = peers;
	const placement = createPlacement({ device, devices, takenOverSecrets });

	const access = wireEngineAccess({ db, log: runLog, documents });

	const { git, projects, catalog, cloneRows, spaces } = wireEngineProjects({
		db,
		log: runLog,
		documents,
		directory,
		hosts,
		options,
		access,
		startHolds: () => startHolds,
		runner: () => runner,
	});

	const { projectFlows, transfer } = wireEngineFlows({
		log: runLog,
		flowDocuments,
		projects,
		ready: () => ready,
		options,
		now,
		access,
	});

	const lifetime = new AbortController();
	internals.signal?.addEventListener("abort", () => lifetime.abort(), {
		once: true,
	});
	const signal = lifetime.signal;
	let disposed = false;
	signal.addEventListener(
		"abort",
		() => {
			disposed = true;
		},
		{ once: true },
	);

	const { leaseStore, leases, services, runHolds } = wireEngineHolds({
		db,
		log: runLog,
		now,
		minuteMs,
		secondMs: internals.secondMs,
		directory,
		relay: hosts?.leases,
		placement,
		onFreed: () => recovery.wakeLeaseSleeps(),
		signal,
	});

	const { artifacts, runner } = wireEngineRunner({
		db,
		dataDir,
		log: runLog,
		bus,
		placement,
		now,
		minuteMs,
		settings: runSettings,
		leases,
		services,
		flows: projectFlows,
		usage: options.usage,
		signal,
		holds: runHolds,
		overdueSweepMs: internals.overdueSweepMs,
	});

	const walk = wireEngineWalk({ log: runLog, bus, runner, peers });
	const startHolds = walk.holds;

	const recovery = wireEngineRecovery({
		db,
		log: runLog,
		bus,
		walk,
		now,
		settings: runSettings,
		schedulerOn: options.scheduler !== false,
		placedElsewhere: (row) => !placement.placedHere(row),
		resumeGraceMs: internals.resumeGraceMs ?? DAEMON_RESUME_GRACE_MS,
		signal,
		access,
		runHolds,
	});

	const recovered = trackHeldLeases({ db, log: runLog, keeper: leases })
		.catch((error) => {
			console.warn("[engine] could not read the leases of the runs", error);
		})
		.then(() => recovery.recoverInterruptedWork());
	const ready = recovered
		.then(() => {
			void leases.renewAll();
		})
		.then(() => documents.openAll())
		.then(async () => {
			ownerId = await directory.selfOwnerId();
		})
		.then(() => recovery.armResumes());
	ready.catch(() => {});
	ready.then(...settleReady);

	const membersName = async (spaceId: string, personId: string) =>
		memberName(await documents.open(spaceId), personId);

	const views = wireEngineViews({
		db,
		log: runLog,
		bus,
		device,
		peers,
		history,
		access,
		signal,
		memberName: membersName,
	});

	const energy = wireEnergy({
		dataDir,
		get: (url) => fetch(url, { signal: AbortSignal.timeout(GRID_TIMEOUT_MS) }),
		steps: drizzleOpenSteps({ db, selfId: () => walk.facts.walkerId(), now }),
		measured: {
			record: async ({ runId, stepId, wh, kind, from, to }) => {
				await runLog.append({
					type: "StepEnergyMeasured",
					runId,
					stepId,
					payload: { wh, kind, from, to },
				});
			},
		},
		marks: options.stepMarks,
		now,
	});
	const hourAt = (at: number) => {
		const fact = energy
			.readHourFact({
				country: runSettings().gridCountry,
				timeZone: localZone(),
				at,
			})
			.catch(() => null);
		const late = new Promise<null>((resolve) => {
			setTimeout(resolve, HOUR_FACT_MS, null).unref();
		});
		return Promise.race([fact, late]);
	};

	const pickHour = (from: number, until: number) =>
		energy.pickStartHour({
			country: runSettings().gridCountry,
			timeZone: localZone(),
			due: from,
			waitUntil: until,
		});

	const start = wireEngineStart({
		ready,
		db,
		log: runLog,
		now,
		projects,
		devices,
		...(hosts ? { hosts } : {}),
		directory,
		selfName: device.name,
		memberName: membersName,
		listRuns: views.reads.listRuns,
		access,
		walk,
		hours: { at: hourAt },
		pick: pickHour,
		forecastHours: (from, until) =>
			energy.readCleanerHours({
				country: runSettings().gridCountry,
				timeZone: localZone(),
				from,
				until,
			}),
	});
	if (options.scheduler !== false) {
		ready.then(
			() => {
				if (disposed) return;
				start.heldTicker.start(signal);
				const meter = energy.meterSteps;
				if (!meter) return;
				const tick = setInterval(() => {
					meter({
						rootPid: process.pid,
						wattsPerCore: runSettings().cpuWatts,
					}).catch((error) =>
						console.error("[energy] reading this computer failed", error),
					);
				}, METER_TICK_MS);
				(tick as { unref?: () => void }).unref?.();
				signal.addEventListener("abort", () => clearInterval(tick), {
					once: true,
				});
			},
			() => {},
		);
	}

	const sched = wireEngineSchedules({
		db,
		log: runLog,
		flows: projectFlows,
		pausedHere: options.pausedHere,
		now,
		tickMs: internals.scheduleTickMs,
		access,
		runs: {
			start: start.places.startForSchedule,
			hold: start.places.holdForSchedule,
			holds: start.places.holdsOfSchedules,
			cancelHold: start.places.cancelScheduleHold,
			status: views.reads.runStatus,
			signal: (projectId, signal) => recovery.signals.send(projectId, signal),
			shownTo: peers.pathsFor,
		},
		projects,
		directory,
		offers: peers.offers,
		secret: options.secret,
		settings: runSettings,
		scheduler: options.scheduler,
		usage: options.usage,
		github: options.github,
		signal,
		ready,
		disposed: () => disposed,
	});

	const move = wireEngineMove({ access, walk, db, peers, walks, device });

	const gates = wireEngineGates({ db, access, walk, artifacts, views, now });

	const answerCosts = wireEngineAnswerCosts({ db, access });

	const acts = wireEngineActions({
		access,
		walk,
		answer: gates.answer,
		move: move.moveRun,
		leases,
		...(options.usage ? { usage: options.usage } : {}),
	});

	const { runFiles, keptWorkGone } = wireEngineCleanup({
		db,
		log: runLog,
		git,
		access,
		projects,
		views,
		runner,
		folders: runFolders,
		dataDir,
		unsentRuns: (runIds) => peers.runs.unsent(runIds),
		now,
		settings: runSettings,
		ready,
		signal,
		internals,
	});

	const spaceMove = wireEngineSpaceMove({
		db,
		documents,
		startHolds,
		holdSchedules: () => sched.schedules.ticker.hold(),
		log: runLog,
		landed,
		flows: projectFlows,
		projects,
		runner,
		options,
		access,
	});

	const spaceFlows = wireEngineSpaceFlows({
		db,
		ready,
		directory,
		projects,
		projectFlows,
		transfer,
		options,
		access,
	});

	const space = createSpaces({
		ready,
		signal,
		log: runLog,
		catalog,
		spaces,
		flows: spaceFlows.flows,
		editing: spaceFlows.editing,
		answerCosts: answerCosts.list,
		moveProject: spaceMove.moveProject,
		openRun: access.openRun,
		runFiles,
		artifacts,
		pathsFor: peers.pathsFor,
		...views.forSpace,
		start: start.places,
		actions: acts.actions,
		moveTargets: move.moveTargets,
		gates: gates.forSpace,
		schedules: sched.schedules,
	});

	const dashboard = wireEngineDashboard({ space, settings: runSettings });

	return engineOf({
		ready,
		recovered,
		lifetime,
		space,
		log: runLog,
		spaces,
		flows: projectFlows,
		spaceMove,
		leaseStore,
		leases,
		landed,
		runner,
		runs: { ...access.runs, ...acts.runs, ...start.runs, ...move.runs },
		gates: gates.cases,
		answerCosts,
		dashboard,
		energy,
		scheduleNotices: sched.notices,
		schedules: sched.schedules,
		pullRequestWatch: sched.pullRequestWatch,
		views,
		keptWorkGone,
		wakeLeaseSleeps: recovery.wakeLeaseSleeps,
		wakeOfflineSleeps: recovery.wakeOfflineSleeps,
	});
}

function drizzleOpenSteps(deps: {
	db: Database;
	selfId(): Promise<string>;
	now(): number;
}): OpenSteps {
	const { db } = deps;
	return {
		async here() {
			const self = await deps.selfId();
			return db
				.select({ runId: step.runId, stepId: step.id })
				.from(step)
				.innerJoin(run, eq(run.id, step.runId))
				.where(
					and(
						eq(step.deviceId, self),
						eq(run.walkerId, self),
						gt(step.createdAt, asDate(deps.now() - DAY_MS)),
						notExists(
							db
								.select({ seq: event.seq })
								.from(event)
								.where(
									and(eq(event.stepId, step.id), eq(event.type, "StepEnded")),
								),
						),
					),
				);
		},
	};
}
