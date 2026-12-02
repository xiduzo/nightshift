import { now } from "@nightshift/time";

import { check, hearHeartbeat, startWatch, type Watch } from "./watch";

export type WatchdogMessage =
	| { kind: "start"; checkEveryMs: number; staleAfterMs: number }
	| { kind: "heartbeat"; at: number };

declare const self: Worker;

let watch: Watch = startWatch(now());
let started = false;

self.onmessage = (event: MessageEvent<WatchdogMessage>) => {
	const message = event.data;
	if (message.kind === "heartbeat") {
		watch = hearHeartbeat(watch, message.at);
		return;
	}
	if (started) return;
	started = true;
	watch = startWatch(now());
	setInterval(() => {
		const result = check(watch, now(), message);
		watch = result.watch;
		if (!result.kill) return;
		console.error(
			`WATCHDOG: the daemon's last heartbeat is ${Math.round(result.age / 1_000)} s old. Its timers stopped, or it hangs. Killing the app: open it again to pick up the runs.`,
		);
		process.kill(process.pid, "SIGKILL");
	}, message.checkEveryMs);
};
