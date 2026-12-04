import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { member } from "@nightshift/db/schema";
import {
	createStepMarks,
	type ExecEvent,
	localDevice,
	NIGHT_SHIFT,
	type SpaceArchive,
	type SyncedDocuments,
} from "@nightshift/engine";
import {
	createSandbox,
	harnessesOf,
	type Sandbox,
	testKnowledge,
	waitFor,
} from "@nightshift/engine/testing";
import { REVIEW_LEARNINGS_KIT } from "@nightshift/flows";
import { kitCommand } from "@nightshift/flows/testing";
import { eq } from "drizzle-orm";
import { type PairedReplicas, pairedReplicas } from "../testing";

let a: Sandbox;
let b: Sandbox;
let c: Sandbox;
let paired: PairedReplicas;
let projectId: string;

beforeEach(async () => {
	[a, b, c] = await Promise.all([
		createSandbox(),
		createSandbox(),
		createSandbox(),
	]);
	paired = await pairedReplicas(a, b);
	({ id: projectId } = await paired.host
		.space(a.spaceId, NIGHT_SHIFT)
		.addProject({ repoPath: a.repoPath }));
	await paired.projectOnDevice(projectId);
});
afterEach(async () => {
	await paired.device.dispose();
	await paired.host.dispose();
	await Promise.all([a, b, c].map((s) => s.cleanup()));
});

const closes: (() => void)[] = [];
afterEach(() => {
	for (const close of closes.splice(0)) close();
});

function knowledgeOn(
	sandbox: Sandbox,
	archive: SpaceArchive,
	synced: SyncedDocuments,
) {
	const { knowledge, folder, close } = testKnowledge(sandbox, {
		pageWaitMs: 10_000,
		archive,
		synced,
		timers: { retryMs: 10 },
	});
	closes.push(close);
	knowledge.connect({ inStep: async () => {} });
	const device = localDevice({
		id: sandbox.deviceId,
		name: sandbox.deviceId,
		harnesses: harnessesOf({}),
		stepMarks: createStepMarks(),
		knowledge,
	});
	const dir = () => folder(projectId);
	return {
		knowledge,
		reconcile: () => knowledge.listing(projectId),
		dir,
		async exec(
			command: string,
			env: Record<string, string> = {},
		): Promise<ExecEvent[]> {
			const events: ExecEvent[] = [];
			for await (const event of device.exec({
				command,
				env,
				cwd: sandbox.repoPath,
				knowledge: { projectId },
				signal: new AbortController().signal,
			})) {
				events.push(event);
			}
			return events;
		},
		read: (path: string) => readFile(join(dir(), path), "utf8"),
		has: (path: string) =>
			stat(join(dir(), path)).then(
				() => true,
				() => false,
			),
	};
}

function hostKnowledge() {
	return knowledgeOn(a, paired.host.archive, paired.hostSynced);
}

async function put(dir: string, path: string, text: string) {
	await mkdir(dirname(join(dir, path)), { recursive: true });
	await writeFile(join(dir, path), text);
}

describe("knowledge in the Space, across paired Devices", () => {
	test("a file a sync writes on one Device is in the folder of the Host and of another Device, with the same content", async () => {
		const third = await paired.pair(c, "C");
		await third.projectOnDevice(projectId);
		const onA = hostKnowledge();
		const onB = knowledgeOn(b, paired.device.archive, paired.synced);
		const onC = knowledgeOn(c, third.engine.archive, third.synced);

		const ran = await onB.exec(
			'mkdir -p "$NS_KNOWLEDGE/wiki" && printf "# Home\\n\\nThe wiki.\\n" > "$NS_KNOWLEDGE/wiki/Home.md"',
		);
		expect(ran.at(-1)).toMatchObject({ type: "exit", exitCode: 0 });
		const archived = await readdir(
			join(a.dataDir, "archive", a.spaceId, "knowledge"),
		);
		expect(archived).toHaveLength(1);

		await onA.reconcile();
		const onCRead = await onC.exec('cat "$NS_KNOWLEDGE/wiki/Home.md"');
		expect(onCRead[0]).toMatchObject({
			type: "output",
			text: "# Home\n\nThe wiki.\n",
		});
		expect(await onA.read("wiki/Home.md")).toBe("# Home\n\nThe wiki.\n");
		const listing = await onA.reconcile();
		expect(listing.files.map((f) => f.path)).toEqual(["wiki/Home.md"]);
	});

	test("a learning proposed on one Device is kept through the review kit on another, and the first sees it accepted", async () => {
		const third = await paired.pair(c, "C");
		await third.projectOnDevice(projectId);
		const onA = hostKnowledge();
		const onB = knowledgeOn(b, paired.device.archive, paired.synced);
		const onC = knowledgeOn(c, third.engine.archive, third.synced);

		await put(
			onB.dir(),
			"learnings/proposed/run-1.md",
			"# Learnings of run run-1\n\n- Run the tests with bun.\n- The API lives in packages/api.\n",
		);
		await onB.reconcile();
		expect((await onA.reconcile()).proposed).toBe(2);

		const { command, env } = kitCommand(REVIEW_LEARNINGS_KIT, "keep", {
			list: { data: { files: " run-1.md" } },
		});
		const ran = await onC.exec(command, env);
		expect(ran.at(-1)).toMatchObject({ type: "exit", exitCode: 0 });
		expect(await onC.has("learnings/proposed/run-1.md")).toBe(false);

		await onB.reconcile();
		await onA.reconcile();
		for (const knowledge of [onA, onB]) {
			expect(await knowledge.has("learnings/proposed/run-1.md")).toBe(false);
			expect(await knowledge.read("learnings/accepted/run-1.md")).toContain(
				"- Run the tests with bun.\n- The API lives in packages/api.\n",
			);
		}
		expect((await onA.reconcile()).proposed).toBe(0);
	});

	test("a Device that cannot reach its Host works on its own copy; its change reaches the others when the Host is back", async () => {
		const onA = hostKnowledge();
		const onB = knowledgeOn(b, paired.device.archive, paired.synced);
		await put(onB.dir(), "notes.md", "first\n");
		await onB.reconcile();
		await onA.reconcile();

		paired.memory.down();
		await put(onB.dir(), "notes.md", "written offline\n");
		await onB.reconcile();
		await onA.reconcile();
		expect(await onA.read("notes.md")).toBe("first\n");

		paired.memory.up();
		await waitFor(async () => {
			await onA.reconcile();
			return (await onA.read("notes.md")) === "written offline\n";
		});
	});

	test("the Host keeps content only with its hash, from a Device of a Member who may start runs, and gives it to Members", async () => {
		const client = paired.memory.client(paired.key);
		const content = Buffer.from("# Home\n").toString("base64");
		const sha256 =
			"0000000000000000000000000000000000000000000000000000000000000000";
		await expect(
			client.archive.knowledgePut({ spaceId: a.spaceId, sha256, content }),
		).rejects.toThrow("does not have the hash");

		const bytes = new TextEncoder().encode("# Home\n");
		const hash = createHash("sha256").update(bytes).digest("hex");
		const entry = {
			ref: { kind: "content" as const, spaceId: a.spaceId, sha256: hash },
			content: bytes,
		};
		await paired.device.archive.put(entry);
		const get = () =>
			client.archive.knowledgeGet({ spaceId: a.spaceId, sha256: hash });
		expect(Buffer.from((await get()) ?? "", "base64").toString()).toBe(
			"# Home\n",
		);

		await a.db
			.update(member)
			.set({ role: "viewer" })
			.where(eq(member.userId, paired.personId));
		await expect(paired.device.archive.put(entry)).rejects.toThrow(
			"does not allow",
		);
		expect(await get()).not.toBeNull();
	});
});
