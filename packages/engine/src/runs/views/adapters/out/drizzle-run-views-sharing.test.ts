import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { Database } from "@nightshift/db";
import { project } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import {
	createRunBus,
	getRunRow,
	type RunBus,
	type RunLog,
} from "../../../../log";
import type { RunStreamItem } from "../../../../read";
import * as derivedSteps from "../../../../read/run-views";
import { ownDevice } from "../../../../testing/alone-directory";
import { testRunLog } from "../../../../testing/run-log";
import { insertRunRows } from "../../../../testing/run-rows";
import { localSpaceId } from "../../../../testing/test-support";
import type { RunViews } from "../../application/ports";
import { drizzleRunViews } from "./drizzle-run-views";

const RUN = "run-of-the-shared-derivation";

let db: Database;
let log: RunLog;
let bus: RunBus;
let views: RunViews;
const controllers: AbortController[] = [];

beforeEach(async () => {
	db = await migratedDb();
	const deviceId = (await ownDevice(db)).id;
	const spaceId = await localSpaceId(db);
	await db.insert(project).values({ id: "p", spaceId, name: "p" });
	await insertRunRows(db, {
		id: RUN,
		spaceId,
		projectId: "p",
		flow: "{}",
		title: "r1",
		worktreePath: "/w",
		branch: "b",
		baseRef: "main",
		walkerId: deviceId,
		deviceId: deviceId,
		deviceNames: JSON.stringify({ [deviceId]: "Mac" }),
	});
	log = testRunLog(db, { walkerId: deviceId, dataDir: "/nowhere" });
	bus = createRunBus();
	views = drizzleRunViews({
		db,
		log,
		bus,
		deviceId,
		harnessOf: () => undefined,
		walkers: async (_spaceId, ids) =>
			new Map(ids.map((id) => [id, { id, name: null, thisDevice: true }])),
		pendingCommands: async () => new Map(),
		stepEntries: async function* () {},
		ownEntries: async () => [],
	});
	await log.append({
		type: "RunStarted",
		runId: RUN,
		payload: {
			projectId: "p",
			flowName: "f",
			title: "t",
			start: "a",
			inputs: {},
		},
	});
});

afterEach(() => {
	for (const controller of controllers.splice(0)) controller.abort();
});

async function watcher() {
	const controller = new AbortController();
	controllers.push(controller);
	const items: RunStreamItem[] = [];
	const row = await getRunRow(db, RUN);
	void (async () => {
		for await (const item of views.watch(row, controller.signal, 0)) {
			items.push(item);
		}
	})();
	return items;
}

async function until(done: () => boolean) {
	for (let tries = 0; !done(); tries++) {
		if (tries > 400) throw new Error("It did not happen in time.");
		await Bun.sleep(5);
	}
}

const sentStep = (items: RunStreamItem[], stepId: string) =>
	items.some((item) => item.kind === "step" && item.step.id === stepId);

describe("the views over the run log", () => {
	test("every watcher of a run shares one derivation of its steps per append", async () => {
		const watchers = await Promise.all(
			Array.from({ length: 4 }, () => watcher()),
		);
		await until(() =>
			watchers.every((items) => items.some((i) => i.kind === "status")),
		);
		const derive = spyOn(derivedSteps, "deriveSteps");
		try {
			for (const stepId of ["s1", "s2", "s3"]) {
				derive.mockClear();
				await log.append({
					type: "StepStarted",
					runId: RUN,
					stepId,
					payload: {
						nodeId: "a",
						nodeType: "agent",
						visit: 1,
						transcriptPath: `/t/${stepId}`,
						deviceId: "d1",
						logPath: null,
					},
				});
				bus.publish(RUN, { kind: "step-changed", stepId });
				await until(() => watchers.every((items) => sentStep(items, stepId)));
				await Bun.sleep(20);
				const shown = await log.state(RUN);
				const own = derive.mock.calls.filter(([run]) => run === shown);
				expect(own).toHaveLength(1);
			}
		} finally {
			derive.mockRestore();
		}
	});
});
