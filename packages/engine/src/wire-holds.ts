import type { Database } from "@nightshift/db";
import type { DeviceDirectory, LeaseHost } from "./contract";
import { combineHolds, type createPlacement } from "./graph";
import {
	createLeaseKeeper,
	createLeaseStore,
	leaseHolds,
	leasesLost,
} from "./leases";
import { getRunRow, type RunLog } from "./log";
import { createServiceKeeper, serviceHolds } from "./services";

export function wireEngineHolds(deps: {
	db: Database;
	log: RunLog;
	now(): number;
	minuteMs: number;
	secondMs: number | undefined;
	directory: Pick<DeviceDirectory, "hostedElsewhere">;
	relay: LeaseHost | undefined;
	placement: Pick<ReturnType<typeof createPlacement>, "deviceById">;
	onFreed(): void;
	signal: AbortSignal;
}) {
	const { db, log: runLog, now, directory, placement } = deps;
	const leaseStore = createLeaseStore({ db, now });
	const leases = createLeaseKeeper({
		db,
		store: leaseStore,
		hostedElsewhere: (spaceId) => directory.hostedElsewhere(spaceId),
		...(deps.relay ? { relay: deps.relay } : {}),
		walkerId: () => runLog.walkerId(),
		minuteMs: deps.minuteMs,
		onFreed: () => deps.onFreed(),
		onLost: (runId, names) => leasesLost({ log: runLog }, runId, names),
	});
	leases.start(deps.signal);
	const services = createServiceKeeper({
		now,
		...(deps.secondMs !== undefined ? { secondMs: deps.secondMs } : {}),
	});
	const runHolds = combineHolds([
		leaseHolds({ keeper: leases, log: runLog }),
		serviceHolds({
			keeper: services,
			log: runLog,
			deviceOf: async (runId, deviceId) =>
				placement.deviceById(deviceId, await getRunRow(db, runId)),
		}),
	]);
	return { leaseStore, leases, services, runHolds };
}
