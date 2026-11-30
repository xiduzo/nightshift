import { Database } from "bun:sqlite";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	HocuspocusProvider,
	HocuspocusProviderWebsocket,
} from "@hocuspocus/provider";
import * as Y from "yjs";

import {
	type Daemon,
	SERVER_DIR,
	startDaemon,
	stopDaemon,
	waitFor,
} from "../test-daemons";

const root = mkdtempSync(join(tmpdir(), "nightshift-two-devices-"));

let a: Daemon;
let b: Daemon;

beforeAll(async () => {
	[a, b] = await Promise.all([
		startDaemon(root, "a", { NIGHTSHIFT_HOST: "on" }),
		startDaemon(root, "b", {}),
	]);
}, 60_000);

afterAll(async () => {
	await Promise.all([stopDaemon(a), stopDaemon(b)]);
	rmSync(root, { recursive: true, force: true });
});

describe("two Devices", () => {
	test("a daemon that is not a Host answers on 127.0.0.1 and localhost", async () => {
		const port = new URL(b.url).port;
		for (const host of ["127.0.0.1", "localhost"]) {
			expect(await (await fetch(`http://${host}:${port}/`)).text()).toBe("OK");
		}
	});

	test("B joins A, A's Person approves, B syncs its document with A, revoking ends B's link", async () => {
		const cli = Bun.spawn(
			["bun", "src/join-cli.ts", a.url, "--daemon", b.url],
			{ cwd: SERVER_DIR, stdout: "pipe", stderr: "pipe" },
		);
		const output: string[] = [];
		const reader = (async () => {
			const decoder = new TextDecoder();
			for await (const chunk of cli.stdout) output.push(decoder.decode(chunk));
		})();
		const code = await waitFor(
			() => /\b([A-Z0-9]{4})-([A-Z0-9]{4})\b/.exec(output.join("")),
			(match) => match !== null,
		);
		const userCode = `${code?.[1]}${code?.[2]}`;
		expect(output.join("")).toContain(
			`${new URL("http://localhost:3001/devices").toString()}?pair=${userCode}`,
		);

		const bId = (await b.client.devices.list()).thisComputer?.id as string;
		const review = await a.client.devices.review({ userCode });
		expect(review.device).toMatchObject({
			id: bId,
			platform: process.platform,
		});
		await a.client.devices.approve({ userCode });

		expect(await cli.exited).toBe(0);
		await reader;
		expect(output.join("")).toContain("Paired with");

		const hostOfB = await waitFor(
			async () => (await b.client.devices.list()).thisComputer?.hosts ?? [],
			(hosts) => hosts[0]?.status === "online",
		);
		expect(hostOfB[0]).toMatchObject({ role: "home", address: a.url });
		const onA = await waitFor(
			async () => (await a.client.devices.list()).devices,
			(devices) => devices[0]?.online === true,
		);
		expect(onA[0]).toMatchObject({ id: bId, homeHost: a.url, revokedAt: null });

		const copy = new Y.Doc();
		const provider = new HocuspocusProvider({
			websocketProvider: new HocuspocusProviderWebsocket({
				url: `ws://127.0.0.1:${new URL(a.url).port}/sync`,
			}),
			name: `device:${bId}`,
			document: copy,
			token: "this-computer",
		});
		provider.attach();
		try {
			await waitFor(
				() => copy.getMap("meta").get("deviceId"),
				(id) => id === bId,
			);
		} finally {
			provider.destroy();
		}

		const aId = (await a.client.devices.list()).thisComputer?.id as string;
		await waitFor(
			() => copyOn(b, aId),
			(copied) => copied,
		);
		const aName = (await a.client.devices.list()).thisComputer?.name;
		const othersOnB = await waitFor(
			() => b.client.devices.others(),
			(others) => others.some((d) => d.id === aId && d.name === aName),
		);
		expect(othersOnB.map((d) => d.id)).toEqual([aId]);
		const othersOnA = await waitFor(
			() => a.client.devices.others(),
			(others) => others.length > 0,
		);
		expect(othersOnA).toEqual([
			expect.objectContaining({ id: bId, online: true, secrets: [] }),
		]);

		await a.client.devices.revoke({ deviceId: bId });
		const after = await waitFor(
			async () => (await b.client.devices.list()).thisComputer?.hosts ?? [],
			(hosts) => hosts[0]?.status === "revoked",
		);
		expect(after).toHaveLength(1);
		await waitFor(
			() => copyOn(b, aId),
			(copied) => !copied,
		);
		expect((await a.client.devices.list()).devices[0]).toMatchObject({
			online: false,
			revokedAt: expect.any(Number),
		});

		const log = new Database(join(a.dataDir, "nightshift.db"), {
			readonly: true,
		});
		const types = log
			.query<{ type: string }, []>(
				"select type from event where type like 'Device%' order by seq",
			)
			.all()
			.map((row) => row.type);
		log.close();
		expect(types).toEqual([
			"DeviceJoined",
			"DeviceOnline",
			"DeviceRevoked",
			"DeviceOffline",
		]);
	}, 60_000);
});

function copyOn(daemon: Daemon, deviceId: string): boolean {
	const db = new Database(join(daemon.dataDir, "nightshift.db"), {
		readonly: true,
	});
	try {
		return (
			db
				.query<{ name: string }, [string]>(
					"select name from ydoc where name = ?",
				)
				.get(`device-copy:${deviceId}`) !== null
		);
	} finally {
		db.close();
	}
}
