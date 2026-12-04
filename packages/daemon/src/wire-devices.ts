import type { Database } from "@nightshift/db";
import {
	deviceDirectory,
	machineFingerprint,
	servedDocuments,
	startDevices,
	wireRegistry,
} from "@nightshift/devices";
import { documentRows } from "@nightshift/engine";
import { isThisComputer } from "./http";
import {
	type DaemonEnv,
	type HotRegistry,
	type HotSlots,
	hot,
	secretsKey,
} from "./runtime";
import { keepSync } from "./sync";

type DevicesDeps = Parameters<typeof startDevices>[0];
type DevicesRuntime = Awaited<ReturnType<typeof startDevices>>;
type Sessions = Parameters<typeof servedDocuments>[0]["sessions"];

export function openRegistry(db: Database, options: { dev: boolean }) {
	const registry = wireRegistry({ db });
	return {
		directory: deviceDirectory(db),
		self: () => registry.ensureSelfDevice({ dev: options.dev }),
		owner: {
			ownerId: () => registry.readSelfOwner(),
			setOwner: (personId: string) => registry.setSelfOwner({ personId }),
		},
	};
}

export async function wireDaemonDevices(
	deps: Omit<
		DevicesDeps,
		| "dev"
		| "devLinkHost"
		| "machine"
		| "scheduler"
		| "secret"
		| "disconnect"
		| "kept"
		| "ownSecrets"
		| "secretsKey"
		| "hostClient"
		| "documentChannel"
	> & {
		dev: boolean;
		env: DaemonEnv;
		slots: Pick<HotSlots<HotRegistry>, "handOver" | "keep">;
		connections: DevicesDeps["ownSecrets"] & {
			webhookSecret: NonNullable<DevicesDeps["secret"]>;
		};
		scheduler: AbortController;
		hosts?: DevicesDeps["hostClient"];
		documentChannel?: DevicesDeps["documentChannel"];
		sessions: Omit<Sessions, "isThisComputer">;
		trustedOrigins: ReadonlySet<string>;
		started: (devices: DevicesRuntime) => void;
	},
) {
	const { dev, env, db, documents, connections } = deps;
	deps.slots.handOver("nightshiftDevices", (handover) => handover.release());
	const devices = await startDevices({
		...(dev ? { dev: true } : {}),
		...(env.NIGHTSHIFT_DEV_LINK_HOST === "true" ? { devLinkHost: true } : {}),
		machine: env.NODE_ENV === "test" ? null : await machineFingerprint({ dev }),
		auth: deps.auth,
		db,
		env,
		settings: deps.settings,
		profiles: deps.profiles,
		document: deps.document,
		documents,
		spaces: deps.spaces,
		flows: deps.flows,
		self: deps.self,
		ownerId: deps.ownerId,
		local: deps.local,
		stepMarks: deps.stepMarks,
		dataDir: deps.dataDir,
		archive: deps.archive,
		keyStore: deps.keyStore,
		secretsKey: secretsKey({ ...process.env, ...env }, deps.dataDir),
		ownSecrets: connections,
		scheduler:
			env.NIGHTSHIFT_SCHEDULER === "off"
				? false
				: { signal: deps.scheduler.signal },
		usage: deps.usage,
		secret: (name, project) => connections.webhookSecret(name, project),
		disconnect: (deviceId) =>
			hot.nightshiftSync?.disconnect(
				(context) => context.deviceId === deviceId,
			),
		moveRows: deps.moveRows,
		projectsMoved: deps.projectsMoved,
		kept: hot,
		...(deps.hosts ? { hostClient: deps.hosts } : {}),
		...(deps.documentChannel ? { documentChannel: deps.documentChannel } : {}),
	});
	deps.started(devices);

	const sync = await keepSync(
		deps.slots,
		servedDocuments({
			db,
			documents,
			rows: documentRows(db),
			registry: devices.engine.devices,
			deviceKey: (token) => devices.host.syncKey(token),
			sessions: {
				...deps.sessions,
				isThisComputer: (peer, request) =>
					isThisComputer(peer, request, deps.trustedOrigins),
			},
		}),
	);
	return { devices, sync };
}
