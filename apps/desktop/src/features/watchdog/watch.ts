export type Watch = {
	lastHeartbeatAt: number;
	lastCheckAt: number;
	staleReads: number;
};

export type WatchLimits = { checkEveryMs: number; staleAfterMs: number };

export function startWatch(at: number): Watch {
	return { lastHeartbeatAt: at, lastCheckAt: at, staleReads: 0 };
}

export function hearHeartbeat(watch: Watch, at: number): Watch {
	return { ...watch, lastHeartbeatAt: Math.max(watch.lastHeartbeatAt, at) };
}

export function check(
	watch: Watch,
	at: number,
	limits: WatchLimits,
): { watch: Watch; age: number; kill: boolean } {
	const sinceLastCheck = at - watch.lastCheckAt;
	const asleepMs =
		sinceLastCheck > limits.checkEveryMs * 2
			? sinceLastCheck - limits.checkEveryMs
			: 0;
	const lastHeartbeatAt = watch.lastHeartbeatAt + asleepMs;
	const age = at - lastHeartbeatAt;
	const staleReads =
		asleepMs === 0 && age > limits.staleAfterMs ? watch.staleReads + 1 : 0;
	return {
		watch: { lastHeartbeatAt, lastCheckAt: at, staleReads },
		age,
		kill: staleReads >= 2,
	};
}
