import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { project, user } from "@nightshift/db/schema";
import type { RunWalker } from "@nightshift/engine";
import {
	createSpaceDocuments,
	NIGHT_SHIFT,
	type SpaceDocuments,
} from "@nightshift/engine";
import {
	createSandbox,
	type Sandbox,
	testRunLog,
	waitFor,
} from "@nightshift/engine/testing";
import type { Flow } from "@nightshift/flows";
import { FLOW_VERSION } from "@nightshift/flows";
import { now } from "@nightshift/time";
import { eq } from "drizzle-orm";
import { createTestPeerEngine, withPeers } from "../testing";
import { deviceDirectory } from "../wire-peers-directory";
import type { PeerEngine } from "../wire-peers-engine";

let a: Sandbox;
let b: Sandbox;
let documentsB: SpaceDocuments;
let engineA: PeerEngine;
let engineB: PeerEngine;
let runId: string;

const HOST = "the-host";

const gateFlow: Flow = {
	version: FLOW_VERSION,
	inputs: [],
	outputs: [],
	start: "ship",
	nodes: [
		{
			id: "ship",
			type: "decision",
			position: { x: 0, y: 0 },
			prompt: "Ship it?",
			options: [{ name: "approve" }, { name: "reject" }],
			by: "person",
			decider: "typesafe",
		},
	],
	edges: [],
} as Flow;

function engineOf(sandbox: Sandbox, documents?: SpaceDocuments): PeerEngine {
	return createTestPeerEngine(
		withPeers({
			db: sandbox.db,
			harnesses: {},
			deviceId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
			scheduler: false,
			...(documents ? { spaceDocuments: documents } : {}),
		}),
		{
			runLog: testRunLog(sandbox.db, {
				walkerId: sandbox.deviceId,
				dataDir: sandbox.dataDir,
			}),
		},
	);
}

beforeEach(async () => {
	[a, b] = await Promise.all([createSandbox(), createSandbox()]);
	documentsB = createSpaceDocuments({
		db: b.db,
		directory: deviceDirectory(b.db),
	});
	engineA = engineOf(a);
	engineB = engineOf(b, documentsB);
	const { id: projectId } = await engineA
		.space(a.spaceId, NIGHT_SHIFT)
		.addProject({ repoPath: a.repoPath });
	const [row] = await a.db
		.select()
		.from(project)
		.where(eq(project.id, projectId));
	if (!row) throw new Error("A has no project.");
	await b.db.insert(project).values(row);
	runId = (
		await engineA
			.space(a.spaceId, NIGHT_SHIFT)
			.startRun({ projectId, flow: gateFlow })
	).id;
	await waitFor(
		async () =>
			(await engineA.space(a.spaceId, NIGHT_SHIFT).getRun(runId)).status ===
			"waiting",
		{ label: "the Gate" },
	);
	const { rows } = await engineA.exchange.rowsAfter({
		spaces: [a.spaceId],
		cursors: await engineB.exchange.cursorsWith(HOST),
		except: b.deviceId,
	});
	await engineB.exchange.ingest(rows);
});

afterEach(async () => {
	await Promise.all([engineA.dispose(), engineB.dispose()]);
	await documentsB.flush();
	await Promise.all([a.cleanup(), b.cleanup()]);
});

async function walkersOn(engine: PeerEngine): Promise<(RunWalker | null)[]> {
	const space = engine.space(a.spaceId, NIGHT_SHIFT);
	const listed = (await space.listRuns()).find((r) => r.id === runId);
	const gate = (await space.listGates()).find((g) => g.runId === runId);
	return [
		listed?.walker ?? null,
		(await space.getRun(runId)).walker,
		gate?.walker ?? null,
	];
}

async function namedInDocument(name: string) {
	const document = await documentsB.open(a.spaceId);
	await document.change(() =>
		document.devices.set(a.deviceId, { name, updatedAt: now() }),
	);
}

describe("the Walker a run view names", () => {
	test("this computer's run: this computer, by its own name", async () => {
		const self = { id: a.deviceId, name: "test", thisDevice: true };
		expect(await walkersOn(engineA)).toEqual([self, self, self]);
	});

	test("a Device nobody here names: its id, without a name", async () => {
		const other = { id: a.deviceId, name: null, thisDevice: false };
		expect(await walkersOn(engineB)).toEqual([other, other, other]);
	});

	test("a Device without a row here: the name the Space document has for it", async () => {
		await namedInDocument("Studio");
		const other = { id: a.deviceId, name: "Studio", thisDevice: false };
		expect(await walkersOn(engineB)).toEqual([other, other, other]);
	});

	test("a Device paired with this Host: the name of its row, before the Space document's", async () => {
		await namedInDocument("Studio");
		const [owner] = await b.db.select().from(user);
		await engineB.devices.join({
			id: a.deviceId,
			name: "Ada's laptop",
			platform: "test",
			ownerId: owner?.id as string,
			homeHost: null,
		});
		const other = { id: a.deviceId, name: "Ada's laptop", thisDevice: false };
		expect(await walkersOn(engineB)).toEqual([other, other, other]);

		await engineB.devices.revoke(a.deviceId);
		expect(await walkersOn(engineB)).toEqual([other, other, other]);
	});
});
