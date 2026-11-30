import { hostname } from "node:os";

import { createDb, type Database } from "@nightshift/db";
import { daemonLease } from "@nightshift/db/schema";
import { instant, now as timeNow } from "@nightshift/time";
import { type Heartbeat, readHeartbeatFile } from "./heartbeat";
import { pidAlive } from "./lease";

export const HEALTH_STALE_AFTER_MS = 30_000;

export type Health = {
	healthy: boolean;
	status: "running" | "stale" | "stopped" | "none" | "other";
	heartbeatAgeMs: number | null;
};

export function leaseHealth(
	heartbeat: Heartbeat | null,
	options: { now?: number; owner?: string; staleAfterMs?: number } = {},
): Health {
	if (!heartbeat)
		return { healthy: false, status: "none", heartbeatAgeMs: null };
	const heartbeatAgeMs = (options.now ?? timeNow()) - heartbeat.heartbeatAt;
	const status =
		heartbeat.owner === null
			? "stopped"
			: options.owner !== undefined && heartbeat.owner !== options.owner
				? "other"
				: heartbeatAgeMs > (options.staleAfterMs ?? HEALTH_STALE_AFTER_MS)
					? "stale"
					: "running";
	return { healthy: status === "running", status, heartbeatAgeMs };
}

export async function readHeartbeat(db: Database): Promise<Heartbeat | null> {
	const [row] = await db.select().from(daemonLease).limit(1);
	if (!row) return null;
	return {
		owner: row.owner,
		host: row.host,
		pid: row.pid,
		acquiredAt: instant(row.acquiredAt),
		heartbeatAt: instant(row.heartbeatAt),
	};
}

export function elapsedSeconds(etime: string): number | null {
	const match = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/.exec(etime.trim());
	if (!match) return null;
	const [, days = "0", hours = "0", minutes = "0", seconds = "0"] = match;
	return ((+days * 24 + +hours) * 60 + +minutes) * 60 + +seconds;
}

export function processStartedAt(pid: number, now = timeNow()): number | null {
	try {
		const ps = Bun.spawnSync(["ps", "-o", "etime=", "-p", String(pid)]);
		if (ps.exitCode !== 0) return null;
		const seconds = elapsedSeconds(ps.stdout.toString());
		return seconds === null ? null : now - seconds * 1_000;
	} catch {
		return null;
	}
}

export type StopOptions = {
	graceMs?: number;
	log?: (message: string) => void;
	host?: string;
};

export async function stopHolder(
	holder: Heartbeat,
	options: StopOptions = {},
): Promise<boolean> {
	const log = options.log ?? console.log;
	const { pid } = holder;
	if (holder.host !== (options.host ?? hostname())) {
		log(`Night Shift runs on ${holder.host}. Restart it there.`);
		return false;
	}
	if (!pidAlive(pid)) {
		log("Night Shift has stopped already.");
		return false;
	}
	const started = processStartedAt(pid);
	if (started === null || started > holder.acquiredAt + 2_000) {
		log(`Process ${pid} is not the Night Shift that stopped. It stays.`);
		return false;
	}
	log(`Stopping Night Shift (process ${pid}), so that it starts again.`);
	process.kill(pid, "SIGTERM");
	const graceMs = options.graceMs ?? 5_000;
	for (let waited = 0; waited < graceMs && pidAlive(pid); waited += 250) {
		await Bun.sleep(250);
	}
	if (pidAlive(pid)) {
		log("Night Shift did not stop. Killing it.");
		process.kill(pid, "SIGKILL");
	}
	return true;
}

const RECHECK_MS = 15_000;

export type HealthCheck = {
	url: string;
	restart: boolean;
	recheckMs?: number;
	graceMs?: number;
	log?: (message: string) => void;
	host?: string;
};

export async function checkHealth(check: HealthCheck): Promise<0 | 1> {
	const log = check.log ?? console.log;
	const read = async () => {
		const heartbeat = await readLease(check.url);
		return { heartbeat, health: leaseHealth(heartbeat) };
	};
	let { heartbeat, health } = await read();
	if (check.restart && health.status === "stale") {
		await Bun.sleep(check.recheckMs ?? RECHECK_MS);
		({ heartbeat, health } = await read());
	}
	log(describe(health));
	if (health.healthy) return 0;
	if (check.restart && health.status === "stale" && heartbeat) {
		await stopHolder(heartbeat, {
			log,
			graceMs: check.graceMs,
			host: check.host,
		});
	}
	return 1;
}

async function readLease(url: string): Promise<Heartbeat | null> {
	if (url.startsWith("file:")) return readHeartbeatFile(url.slice(5));
	const db = createDb({ DATABASE_URL: url });
	try {
		return await readHeartbeat(db);
	} finally {
		db.$client.close();
	}
}

function describe(health: Health): string {
	const age =
		health.heartbeatAgeMs === null
			? ""
			: ` Its last sign of life was ${Math.round(health.heartbeatAgeMs / 1_000)} s ago.`;
	switch (health.status) {
		case "running":
			return `Night Shift runs.${age}`;
		case "stale":
			return `Night Shift does not respond.${age}`;
		case "stopped":
			return "Night Shift is stopped.";
		default:
			return "Night Shift has not run with this data folder yet.";
	}
}
