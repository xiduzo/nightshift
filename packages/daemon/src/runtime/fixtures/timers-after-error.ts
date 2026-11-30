import { guardProcess } from "../process-guard";

if (process.env.GUARD) {
	guardProcess({ exitOnUncaughtException: process.env.GUARD === "exit" });
}

setTimeout(() => {
	if (process.env.ERROR === "exception") throw new Error("boom");
	void Promise.reject(new Error("boom"));
}, 50);

setTimeout(() => {
	console.log("timers alive");
	process.exit(0);
}, 400);
