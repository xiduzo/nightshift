import { now } from "@nightshift/time";
import { startWatchdog } from "../watchdog";

const die = process.argv[2] === "die";
const watchdog = startWatchdog({ checkEveryMs: 100, staleAfterMs: 1_000 });
setInterval(() => watchdog.heartbeat(now()), 100);

if (die) {
	setTimeout(() => {
		void Promise.reject(new Error("boom"));
	}, 50);
}
setInterval(() => console.log("main timers alive"), 300);
