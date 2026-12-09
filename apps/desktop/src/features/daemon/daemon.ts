import {
	startDaemon as bootDaemon,
	DESKTOP_PORT,
	type DesktopScreen,
	PortTakenError,
	portOf,
} from "@nightshift/daemon";

import { startWatchdog } from "../watchdog";
import { prepareDaemonEnv, readShellPath } from "./daemon-env";

export const DAEMON_PORT = Number(
	process.env.NIGHTSHIFT_DESKTOP_PORT || DESKTOP_PORT,
);
export const DAEMON_URL = `http://localhost:${DAEMON_PORT}`;

export type Daemon = {
	kind: "own" | "shared";
	start(): Promise<void>;
	stop(): Promise<void>;
};

async function probe(): Promise<"nightshift" | "other" | "free"> {
	try {
		const response = await fetch(`${DAEMON_URL}/`, {
			signal: AbortSignal.timeout(1_500),
		});
		return (await response.text()) === "OK" ? "nightshift" : "other";
	} catch {
		return "free";
	}
}

export async function startDaemon(desktop: DesktopScreen): Promise<Daemon> {
	const shell = readShellPath();
	const found = await probe();
	if (found === "nightshift") {
		console.log(`Using the Night Shift daemon at ${DAEMON_URL}.`);
		return { kind: "shared", start: async () => {}, stop: async () => {} };
	}
	if (found === "other") throw new PortTakenError(DAEMON_PORT);

	const boot = () =>
		bootDaemon({
			env: prepareDaemonEnv(DAEMON_URL, DAEMON_PORT, shell),
			port: DAEMON_PORT,
			tlsPort: portOf(process.env.NIGHTSHIFT_TLS_PORT),
			holdEarly: true,
			desktop,
		}).then((daemon) => {
			const watchdog = startWatchdog();
			const unwatch = daemon.onLeaseHeartbeat((at) => watchdog.heartbeat(at));
			return { daemon, watchdog, unwatch };
		});

	let started: ReturnType<typeof boot> | undefined;
	let stopped: Promise<void> | undefined;
	return {
		kind: "own",
		start: async () => {
			started ??= boot();
			await started;
		},
		stop: () => {
			stopped ??= (async () => {
				const running = await started?.catch(() => null);
				if (!running) return;
				running.unwatch();
				running.watchdog.terminate();
				await running.daemon.stop();
			})();
			return stopped;
		},
	};
}
