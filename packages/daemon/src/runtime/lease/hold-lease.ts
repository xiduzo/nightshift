import type { Database } from "@nightshift/db";
import { now } from "@nightshift/time";

import {
	acquireLease,
	LEASE_HEARTBEAT_MS,
	type Lease,
	LeaseHeldError,
} from "./lease";

export type HeldLease = Lease & {
	onHeartbeat(listener: (at: number) => void): () => void;
};

export async function holdLease(
	db: Database,
	exit: (code: number) => void,
): Promise<HeldLease> {
	let lease: Lease;
	try {
		lease = await acquireLease({
			db,
			onLost: (reason) => {
				console.error(
					`SELF-FENCE: ${reason} Another daemon holds this database now. Exiting without writing anything more.`,
				);
				exit(3);
			},
		});
	} catch (error) {
		if (!(error instanceof LeaseHeldError)) throw error;
		console.error(error.message);
		process.exit(1);
	}
	const listeners = new Set<(at: number) => void>();
	const heartbeat = setInterval(() => {
		lease
			.heartbeat()
			.then((written) => {
				if (!written) return;
				const at = now();
				for (const listener of listeners) listener(at);
			})
			.catch((error) => {
				console.error("The lease heartbeat failed:", error);
			});
	}, LEASE_HEARTBEAT_MS);
	heartbeat.unref();
	lease.signal.addEventListener("abort", () => clearInterval(heartbeat), {
		once: true,
	});
	console.log(
		`Holding the database lease: epoch ${lease.epoch}, pid ${lease.pid} on ${lease.host}.`,
	);
	return Object.assign(lease, {
		onHeartbeat(listener: (at: number) => void) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	});
}
