import { now } from "@nightshift/time";

export type WatchdogMessage =
	| { kind: "start"; checkEveryMs: number; staleAfterMs: number }
	| { kind: "heartbeat"; at: number };

declare const self: Worker;

let lastHeartbeatAt = now();
let started = false;

self.onmessage = (event: MessageEvent<WatchdogMessage>) => {
	const message = event.data;
	if (message.kind === "heartbeat") {
		lastHeartbeatAt = Math.max(lastHeartbeatAt, message.at);
		return;
	}
	if (started) return;
	started = true;
	lastHeartbeatAt = now();
	let staleReads = 0;
	setInterval(() => {
		const age = now() - lastHeartbeatAt;
		staleReads = age > message.staleAfterMs ? staleReads + 1 : 0;
		if (staleReads < 2) return;
		console.error(
			`WATCHDOG: the daemon's last heartbeat is ${Math.round(age / 1_000)} s old. Its timers stopped, or it hangs. Killing the app: open it again to pick up the runs.`,
		);
		process.kill(process.pid, "SIGKILL");
	}, message.checkEveryMs);
};
