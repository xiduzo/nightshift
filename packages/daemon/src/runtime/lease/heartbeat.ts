import { Database as Sqlite } from "bun:sqlite";
import { existsSync } from "node:fs";

export type Heartbeat = {
	owner: string | null;
	host: string;
	pid: number;
	acquiredAt: number;
	heartbeatAt: number;
};

export function readHeartbeatFile(path: string): Heartbeat | null {
	if (!existsSync(path)) return null;
	const sqlite = new Sqlite(path, { readonly: true });
	try {
		return sqlite
			.query<Heartbeat, []>(
				"SELECT owner, host, pid, acquired_at AS acquiredAt, heartbeat_at AS heartbeatAt FROM daemon_lease WHERE id = 1",
			)
			.get();
	} catch (error) {
		if (String(error).includes("no such table")) return null;
		throw error;
	} finally {
		sqlite.close();
	}
}
