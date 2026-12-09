import { afterAll, expect, mock, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const shell = Promise.withResolvers<string>();
mock.module("shell-path", () => ({ shellPath: () => shell.promise }));

const dataDir = mkdtempSync(join(tmpdir(), "nightshift-desktop-start-"));
const probe = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	fetch: () => new Response(),
});
const port = probe.port as number;
probe.stop(true);
const before = { ...process.env };
Object.assign(process.env, {
	NODE_ENV: "test",
	NIGHTSHIFT_DESKTOP_PORT: String(port),
	NIGHTSHIFT_DATA_DIR: dataDir,
	NIGHTSHIFT_KEY_STORE: "file",
	NIGHTSHIFT_SCHEDULER: "off",
	NIGHTSHIFT_USAGE: "off",
	NIGHTSHIFT_TELEMETRY: "off",
});
const { startDaemon } = await import("./daemon");

afterAll(() => {
	for (const key of Object.keys(process.env)) {
		if (!(key in before)) delete process.env[key];
	}
	Object.assign(process.env, before);
	rmSync(dataDir, { recursive: true, force: true });
});

const accepts = () =>
	new Promise<boolean>((resolve) => {
		const socket = connect({ host: "127.0.0.1", port });
		socket.once("connect", () => {
			socket.destroy();
			resolve(true);
		});
		socket.once("error", () => resolve(false));
	});

test("the port takes requests before the shell PATH is read, and answers them once it is", async () => {
	const daemon = await startDaemon({
		notifier: { show: async () => {}, withdraw: async () => {} },
	});
	const started = daemon.start();
	try {
		expect(await accepts()).toBe(true);
		let answered = false;
		const early = fetch(`http://127.0.0.1:${port}/`).then((response) => {
			answered = true;
			return response;
		});
		await Bun.sleep(50);
		expect(answered).toBe(false);

		shell.resolve("/from/the/login/shell:/usr/bin:/bin");
		await started;
		const response = await early;
		expect(await response.text()).toBe("OK");
		expect(process.env.PATH?.split(":")).toContain("/from/the/login/shell");
	} finally {
		await daemon.stop();
	}
}, 30_000);
