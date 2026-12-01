import { readFileSync } from "node:fs";
import { join } from "node:path";
import { now } from "@nightshift/time";

import { healthCheck } from "./night-health";

const root = join(import.meta.dir, "..");
const { PORT, WEB_PORT } = process.env;
const port = PORT ?? "3000";
const webPort = WEB_PORT ?? "3001";

const env: Record<string, string | undefined> = { ...process.env, PORT: port };
if (PORT) {
	env.BETTER_AUTH_URL ??= `http://localhost:${port}`;
	env.VITE_SERVER_URL ??= `http://localhost:${port}`;
}
if (WEB_PORT) {
	env.CORS_ORIGIN ??= `http://localhost:${webPort}`;
}

function log(message: string) {
	console.log(`[night] ${message}`);
}

log("building the web app…");
const build = Bun.spawnSync(["bun", "run", "build"], {
	cwd: join(root, "apps", "web"),
	env,
	stdout: "inherit",
	stderr: "inherit",
});
if (build.exitCode !== 0) {
	log(`the web build failed (exit ${build.exitCode}).`);
	process.exit(build.exitCode ?? 1);
}

function spawnServer() {
	return Bun.spawn(["bun", "src/main.ts"], {
		cwd: join(root, "apps", "server"),
		env,
		stdout: "inherit",
		stderr: "inherit",
	});
}

let server = spawnServer();
const web = Bun.spawn(
	["bun", "run", "serve", "--port", webPort, "--strictPort"],
	{
		cwd: join(root, "apps", "web"),
		env,
		stdout: "inherit",
		stderr: "inherit",
	},
);
log(`server pid ${server.pid} on :${port}, web pid ${web.pid} on :${webPort}`);

const ended = Promise.withResolvers<{ name: string; code: number }>();
const restarted = new Set<Bun.Subprocess>();
function watch(name: string, proc: Bun.Subprocess) {
	void proc.exited.then((code) => {
		if (!restarted.has(proc)) ended.resolve({ name, code });
	});
}
watch("server", server);
watch("web", web);

const CHECK_EVERY_MS = 15_000;
const START_GRACE_MS = 60_000;
const KILL_AFTER_MS = 5_000;
const health = healthCheck(
	port,
	env.NIGHTSHIFT_TLS_CERT
		? readFileSync(env.NIGHTSHIFT_TLS_CERT, "utf8")
		: null,
);
let startedAt = now();
let failures = 0;
let restarting = false;
let stopping = false;

async function healthy(): Promise<boolean> {
	try {
		const response = await fetch(health.url, {
			signal: AbortSignal.timeout(5_000),
			...(health.tls ? { tls: health.tls } : {}),
		});
		return response.ok;
	} catch {
		return false;
	}
}

async function restartServer() {
	restarting = true;
	const old = server;
	restarted.add(old);
	log(`the server (pid ${old.pid}) does not respond; restarting it.`);
	old.kill("SIGTERM");
	const exited = await Promise.race([
		old.exited.then(() => true),
		Bun.sleep(KILL_AFTER_MS).then(() => false),
	]);
	if (!exited) {
		old.kill("SIGKILL");
		await old.exited;
	}
	if (!stopping) {
		server = spawnServer();
		watch("server", server);
		startedAt = now();
		log(`server pid ${server.pid} on :${port}`);
	}
	restarting = false;
}

const watchdog = setInterval(async () => {
	if (stopping || restarting || now() - startedAt < START_GRACE_MS) {
		return;
	}
	failures = (await healthy()) ? 0 : failures + 1;
	if (failures < 2 || stopping || restarting) return;
	failures = 0;
	await restartServer();
}, CHECK_EVERY_MS);

function stopAll(signal: NodeJS.Signals = "SIGTERM") {
	if (stopping) return;
	stopping = true;
	clearInterval(watchdog);
	for (const proc of [server, web]) {
		if (proc.exitCode === null) proc.kill(signal);
	}
}

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
	process.on(signal, () => stopAll(signal));
}

const first = await ended.promise;
const bySignal = stopping;
if (!bySignal) log(`${first.name} exited (code ${first.code}); stopping.`);
stopAll();
await Promise.all([server.exited, web.exited]);
process.exit(bySignal ? 0 : first.code || 1);
