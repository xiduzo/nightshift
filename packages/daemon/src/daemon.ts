import { join } from "node:path";
import {
	killAgentProcesses,
	recordAgentProcesses,
	startPriceUpdates,
} from "@nightshift/agents";
import type { Context } from "@nightshift/api/context";
import {
	databaseUrl,
	ensureDataDir,
	resolveDataDir,
} from "@nightshift/db/data-dir";
import { migrateDb } from "@nightshift/db/migrate";
import type { HostClient, OpenDocumentChannel } from "@nightshift/devices";
import {
	createSyncedDocuments,
	killStartedOllama,
	type PersonalSecrets,
	type ProjectSecrets,
} from "@nightshift/engine";
import { createTelemetry } from "@nightshift/telemetry";
import { instant } from "@nightshift/time";
import { reportDeviceFacts } from "./agents";
import { remoteTools } from "./assistant";
import { createHttp, type DaemonServe, trustedOriginsOf } from "./http";
import {
	createKeepAwake,
	engineRunSource,
	type SleepLock,
	systemSleepLock,
} from "./keep-awake";
import type { DesktopScreen } from "./notifications";
import {
	afterStops,
	type DaemonEnv,
	daemonAuthSecret,
	daemonPort,
	exitAfterAgents,
	guardProcess,
	holdLease,
	hot,
	hotSlots,
	killAgentsAtExit,
	lastingStop,
	oneStartAtATime,
	onProcessCrashed,
	processDatabase,
	stopOnSignals,
	stopWithAgents,
} from "./runtime";
import { usageFacts } from "./telemetry";
import { wireDaemonAccess } from "./wire-access";
import { wireDaemonAssistant } from "./wire-assistant";
import { openOwner, wireDaemonAuth } from "./wire-auth";
import { openDeviceConfig, wireDaemonConfig, wireSetups } from "./wire-config";
import { openRegistry, wireDaemonDevices } from "./wire-devices";
import { followRunLearnings, wireDaemonKnowledge } from "./wire-knowledge";
import { wireLocalDevice } from "./wire-local";
import {
	notificationMoves,
	wireDaemonNotifications,
} from "./wire-notifications";
import { wireDaemonProjects, wireProjectCopies } from "./wire-projects";

export type DaemonOptions = {
	port?: number;
	piAcp?: string[];
	migrationsFolder?: string;
	desktop?: DesktopScreen | "system";
	outside?: DaemonOutside;
};

export type DaemonOutside = {
	fetch?: (url: string, init?: RequestInit) => Promise<Response>;
	sleepLock?: SleepLock | null;
	hosts?: (address: string) => HostClient;
	documents?: OpenDocumentChannel;
};

export type DaemonInfo = Context["daemon"] & {
	databaseUrl: string;
	leaseOwner: string;
	reach: "this-computer" | "network";
};

export type Daemon = DaemonServe & {
	info: DaemonInfo;
	ownerHasLogin(): Promise<boolean>;
	stop(): Promise<void>;
	onLeaseHeartbeat(listener: (at: number) => void): () => void;
};

export function createDaemon(
	env: DaemonEnv,
	options: DaemonOptions = {},
): Promise<Daemon> {
	return oneStartAtATime(hot, async () => {
		await afterStops();
		const first = hot.nightshiftLease === undefined;
		try {
			return await makeDaemon(env, options);
		} catch (error) {
			if (first) await hot.nightshiftStop?.();
			throw error;
		}
	});
}

async function makeDaemon(
	env: DaemonEnv,
	options: DaemonOptions,
): Promise<Daemon> {
	guardProcess();
	const port = options.port ?? daemonPort();
	const outside = options.outside ?? {};

	const dev = env.NIGHTSHIFT_DEV === "true";
	const dataDir = ensureDataDir(
		resolveDataDir({
			NIGHTSHIFT_DATA_DIR: env.NIGHTSHIFT_DATA_DIR,
			NIGHTSHIFT_DEV: dev,
		}),
	);
	const authSecret = daemonAuthSecret(env, dataDir);

	const url = databaseUrl(env, dataDir);
	const db = processDatabase(url);
	await migrateDb(db, { migrationsFolder: options.migrationsFolder });

	const slots = hotSlots(hot);
	const stopSlots = lastingStop(() => slots.stop());
	const stop = stopWithAgents(stopSlots);
	killAgentsAtExit();
	stopOnSignals(stop, () => {
		killStartedOllama();
		killAgentProcesses();
	});
	const lease = await slots.keep(
		"nightshiftLease",
		() => holdLease(db, exitAfterAgents),
		(held) => held.release(),
	);
	await recordAgentProcesses(join(dataDir, "agent-processes.json"));

	const documents = await slots.keep(
		"nightshiftDocuments",
		async () => {
			return createSyncedDocuments({
				db,
				onStored: (document) => tellDocument(document.name),
			});
		},
		(kept) => kept.flush(),
	);
	let projectsChanged: (spaceId: string) => void = () => {};
	let tellDocument: (name: string) => void = () => {};
	const registry = openRegistry(db, { dev });
	const projects = wireDaemonProjects({
		db,
		documents,
		directory: registry.directory,
		selfId: async () => device.id,
		projectsChanged: (spaceId) => projectsChanged(spaceId),
	});
	const { spaces, flows, clonePath } = projects;

	const trustedOrigins = trustedOriginsOf(env, port);
	let hostSettings: () => { host: boolean; hostAddresses: readonly string[] } =
		() => ({ host: false, hostAddresses: [] });
	const { auth, hostPolicy, spaceIds } = wireDaemonAuth({
		env,
		db,
		port,
		authSecret,
		onMembersChanged: (spaceId) => spaces.mirrorMembers(spaceId),
		onMemberChange: (change) => engine.logMemberChange(change),
		hostSettings: () => hostSettings(),
	});

	const device = await registry.self();
	const document = await openDeviceConfig({
		db,
		deviceId: device.id,
		documents,
	});
	const owner = await openOwner({ db, auth, self: registry.owner });
	const { person, localSession } = owner;
	const { access, computerAccess } = wireDaemonAccess({
		db,
		spaces,
		ownerId: person.userId,
	});

	await documents.openAll();

	let personalSecrets: PersonalSecrets | null = null;
	let projectSecrets: ProjectSecrets | null = null;
	const { config, keyStore, toolLaunchers } = await wireDaemonConfig({
		computerAccess,
		access,
		env,
		dataDir,
		document,
		personal: () => personalSecrets,
		projects: () => projectSecrets,
	});
	const { settings, connections, profiles } = config;
	hostSettings = () => settings.current();

	await slots.replace(
		"nightshiftFacts",
		() =>
			reportDeviceFacts({
				db,
				document,
				deviceId: device.id,
				name: device.name,
				settings,
			}),
		(timer) => clearInterval(timer),
	);

	const scheduler = await slots.replace(
		"nightshiftScheduler",
		() => new AbortController(),
		(before) => before.abort(),
	);

	let usageSnapshot:
		| (() => Promise<{
				agents: number;
				phone: boolean;
				paired: boolean;
				spaces: number;
				members: number;
		  } | null>)
		| null = null;
	const telemetry = await slots.replace(
		"nightshiftTelemetry",
		() =>
			createTelemetry({
				deviceId: device.id,
				db,
				settings,
				secrets: connections,
				usageSnapshot: () => usageSnapshot?.() ?? Promise.resolve(null),
			}),
		(before) => before.stop(),
	);

	const madeEngine =
		Promise.withResolvers<Pick<typeof engine, "keptWorkGone" | "flows">>();
	let learningsChanged: (spaceId: string, projectId: string) => Promise<void> =
		async () => {};
	const { ollama, archive, knowledge } = await wireDaemonKnowledge({
		env,
		slots,
		db,
		dataDir,
		documents,
		access,
		device,
		usage: telemetry,
		settings,
		secrets: connections,
		learningsChanged: (spaceId, projectId) =>
			learningsChanged(spaceId, projectId),
		flows: {
			flows: async (projectId) =>
				(await madeEngine.promise).flows.flows(projectId),
		},
	});
	const { harnesses, decider, local, stepMarks } = wireLocalDevice({
		computerAccess,
		keptWorkGone: async (run) => (await madeEngine.promise).keptWorkGone(run),
		id: device.id,
		name: device.name,
		config,
		dataDir,
		piAcp: options.piAcp,
		toolLaunchers,
		clonePath,
		knowledge,
		telemetry,
		ollama,
	});

	const fetchPrices = outside.fetch ?? fetch;
	void slots
		.replace(
			"nightshiftPrices",
			(stopped) =>
				startPriceUpdates({
					file: join(dataDir, "prices.json"),
					fetch: (url, init) => fetchPrices(url, { ...init, signal: stopped }),
					onError: (error) => {
						if (stopped.aborted) return;
						console.warn("The price list was not updated:", error);
					},
				}),
			(before) => before.stop(),
		)
		.catch((error) => console.warn("The price list was not updated:", error));

	const { devices, sync } = await wireDaemonDevices({
		dev,
		env,
		slots,
		auth,
		db,
		settings,
		profiles,
		document,
		documents,
		spaces,
		flows,
		self: device,
		ownerId: person.userId,
		local,
		stepMarks,
		dataDir,
		archive,
		keyStore,
		connections,
		scheduler,
		usage: telemetry,
		moveRows: [notificationMoves(db, settings, person)],
		projectsMoved: (move) => knowledge.moved(move),
		hosts: outside.hosts,
		documentChannel: outside.documents,
		sessions: {
			auth,
			localSession,
			ownerId: person.userId,
			policy: hostPolicy,
		},
		trustedOrigins,
		started: (started) => {
			madeEngine.resolve(started.engine);
			personalSecrets = started.personalSecrets;
			projectSecrets = started.projectSecrets;
			knowledge.connect({
				inStep: started.inStep,
				keeps: async (spaceId) =>
					(await started.engine.hostSpaces.hostOf(spaceId)) === null,
			});
		},
	});
	const { engine } = devices;

	const screens = await wireDaemonNotifications({
		db,
		auth,
		env,
		engine,
		settings,
		device,
		owner: person,
		desktop: options.desktop,
		slots,
		documents,
	});
	const { notifications } = screens;
	projectsChanged = screens.projectsChanged;
	tellDocument = screens.tellDocument;
	learningsChanged = screens.learningsChanged;
	usageSnapshot = () =>
		usageFacts({
			db,
			settings,
			listScreens: (personId) => notifications.targets.kindsOf(personId),
			devices: devices.devices,
			ownerId: person.userId,
		});
	telemetry.follow(engine);
	telemetry.note({
		kind: "install-started",
		entry: options.desktop ? "desktop" : "server",
		host: settings.current().host,
	});
	onProcessCrashed(() => {
		telemetry.note({ kind: "process-crashed" });
	});

	const keepAwake = await slots.replace(
		"nightshiftKeepAwake",
		() =>
			createKeepAwake({
				enabled: () => settings.current().keepAwake,
				runs: engineRunSource(engine, () => spaceIds()),
				lock:
					outside.sleepLock !== undefined
						? outside.sleepLock
						: systemSleepLock(),
			}),
		(before) => before.stop(),
	);
	void keepAwake.start();

	const projectSetup = await wireProjectCopies({
		computerAccess,
		slots,
		dataDir,
		spaceIds: () => spaceIds(),
		space: (spaceId, actor) => engine.space(spaceId, actor),
		settings,
		usage: telemetry,
	});

	const asked = (at: { spaceId: string; personId: string }) =>
		engine.space(at.spaceId, { personId: at.personId, door: "session" });
	const setups = await wireSetups({
		computerAccess,
		slots,
		config,
		toolLaunchers,
		deviceId: device.id,
		space: (at) => engine.space(at.spaceId, at.actor),
		ollama,
		usage: telemetry,
	});

	const info: DaemonInfo = {
		dataDir,
		device: { ...device, ownerId: person.userId },
		lease: {
			host: lease.host,
			pid: lease.pid,
			epoch: lease.epoch,
			since: instant(lease.since),
		},
		databaseUrl: url,
		leaseOwner: lease.owner,
		reach: devices.reach,
	};

	const assistant = wireDaemonAssistant({
		config,
		harnesses,
		decider,
		dataDir,
		clonePath,
		withoutFolder: projects.withoutFolder,
		space: asked,
		engine,
		personId: person.userId,
	});
	await followRunLearnings({
		slots,
		runs: engine,
		compareNotes: engine.dashboard.readNoteEffects,
		knowledge,
		learner: assistant.learner,
	});

	const http = createHttp({
		...config,
		auth,
		db,
		dataDir,
		localSession,
		hostPolicy,
		trustedOrigins,
		deviceKeyOf: (headers) => devices.host.keyOf(headers),
		answerMcp: remoteTools({ ui: env.CORS_ORIGIN }),
		devices: devices.devices,
		exchange: devices.hostExchange,
		offers: devices.offers,
		engine,
		settings,
		notifications,
		toolLaunchers,
		configUse: setups.configUse,
		assistant: assistant.withCosts(),
		checks: setups.checks,
		agentSetup: setups.agentSetup,
		deciderSetup: setups.deciderSetup,
		usage: telemetry,
		knowledge,
		ollama,
		projectSetup,
		daemon: {
			dataDir: info.dataDir,
			device: info.device,
			lease: info.lease,
		},
		corsOrigin: env.CORS_ORIGIN,
		leaseOwner: lease.owner,
		logRequests: dev,
		sync,
		serve: devices.serve,
	});

	return {
		...http,
		info,
		ownerHasLogin: owner.ownerHasLogin,
		stop,
		onLeaseHeartbeat: (listener) => lease.onHeartbeat(listener),
	};
}
