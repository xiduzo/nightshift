import { afterAll, beforeAll, expect, test } from "bun:test";
import type { KnowledgeSource } from "@nightshift/flows";
import { createSpaceArchive } from "../archive";
import type { Actor } from "../contract";
import { createSyncedDocuments } from "../documents";
import { createSandbox, type Sandbox } from "../testing/test-support";
import { createKnowledgeFolderLocks, type Knowledge, wireKnowledge } from ".";

const ACTOR: Actor = { personId: "person", door: "session" };
const ASKED = new Error("asked");

let sandbox: Sandbox;
beforeAll(async () => {
	sandbox = await createSandbox();
});
afterAll(() => sandbox.cleanup());

function knowledge() {
	const asked: unknown[][] = [];
	const built = wireKnowledge({
		db: sandbox.db,
		access: {
			async openSpace(...args) {
				asked.push(args);
				throw ASKED;
			},
			async mayAct() {
				throw ASKED;
			},
		},
		dataDir: sandbox.dataDir,
		documents: createSyncedDocuments({ db: sandbox.db }),
		archive: createSpaceArchive(sandbox.dataDir),
		folderLocks: createKnowledgeFolderLocks(),
		device: { id: sandbox.deviceId, name: "test" },
		notifications: { learningsChanged: async () => {} },
		flows: { flows: async () => ({}) },
	});
	return { built, asked };
}

const SPACE = {} as Parameters<Knowledge["sources"]>[0];
const MAY = { schedules: true };
const BY = { id: "by", name: "By" };
const NOTE = { id: "note", index: 0 };
const KEPT = { file: "learnings/accepted/a.md", id: "0123456789abcdef" };
const CHANGES = { run: ["start"] };
const IN = { spaceId: "space", projectId: "project" };

const requests: Record<
	string,
	[need: object | null, request: (knowledge: Knowledge) => Promise<unknown>]
> = {
	setMeaning: [
		CHANGES,
		(k) =>
			k.setMeaning(ACTOR, { spaceId: "space", projectId: "project", on: true }),
	],
	look: [
		{ flow: ["save"] },
		(k) => k.look(ACTOR, { spaceId: "space", projectId: "project", urls: [] }),
	],
	setReader: [
		CHANGES,
		(k) =>
			k.setReader(ACTOR, {
				spaceId: "space",
				projectId: "project",
				setting: { kind: "nightshift" },
			}),
	],
	settleLearning: [
		CHANGES,
		(k) =>
			k.settleLearning(ACTOR, {
				by: { id: "person-ada", name: "Ada" },
				spaceId: "space",
				projectId: "project",
				id: "id",
				decision: "keep",
			}),
	],
	settleNote: [
		CHANGES,
		(k) =>
			k.settleNote(ACTOR, {
				spaceId: "space",
				projectId: "project",
				note: NOTE,
				decision: "keep",
				by: BY,
			}),
	],
	tellLearning: [
		CHANGES,
		(k) =>
			k.tellLearning(ACTOR, {
				spaceId: "space",
				projectId: "project",
				note: "note",
				by: BY,
			}),
	],
	retireNote: [
		CHANGES,
		(k) =>
			k.retireNote(ACTOR, {
				spaceId: "space",
				projectId: "project",
				note: KEPT,
				by: BY,
			}),
	],
	keepNote: [
		CHANGES,
		(k) =>
			k.keepNote(ACTOR, {
				spaceId: "space",
				projectId: "project",
				note: KEPT,
				by: BY,
			}),
	],
	restoreNote: [
		CHANGES,
		(k) =>
			k.restoreNote(ACTOR, {
				spaceId: "space",
				projectId: "project",
				note: KEPT,
			}),
	],
	moveNote: [
		CHANGES,
		(k) =>
			k.moveNote(ACTOR, {
				spaceId: "space",
				projectId: "project",
				note: KEPT,
				scope: { kind: "project" },
			}),
	],
	setLearningMode: [
		CHANGES,
		(k) =>
			k.setLearningMode(ACTOR, {
				spaceId: "space",
				projectId: "project",
				mode: "ask",
			}),
	],
	markQuestion: [
		CHANGES,
		(k) =>
			k.markQuestion(ACTOR, {
				spaceId: "space",
				projectId: "project",
				query: "query",
				answers: [],
				by: null,
			}),
	],
	markNotTopic: [
		CHANGES,
		(k) =>
			k.markNotTopic(ACTOR, {
				spaceId: "space",
				projectId: "project",
				word: "word",
				notTopic: true,
				by: null,
			}),
	],
	"sources.save": [
		{ flow: ["save"] },
		(k) =>
			k.sources(SPACE).save(ACTOR, {
				spaceId: "space",
				projectId: "project",
				source: {} as KnowledgeSource,
				may: MAY,
			}),
	],
	"sources.remove": [
		{ flow: ["remove"] },
		(k) =>
			k.sources(SPACE).remove(ACTOR, {
				spaceId: "space",
				projectId: "project",
				name: "name",
				files: false,
				may: MAY,
			}),
	],
	"sources.sync": [
		CHANGES,
		(k) =>
			k.sources(SPACE).sync(ACTOR, {
				spaceId: "space",
				projectId: "project",
				name: "name",
				startedBy: "starter",
			}),
	],
	learnings: [
		null,
		(k) => k.learnings(ACTOR, { spaceId: "space", projectIds: [] }),
	],
	keptLearnings: [null, (k) => k.keptLearnings(ACTOR, IN)],
	noteMoments: [null, (k) => k.noteMoments(ACTOR, IN)],
	retiredLearnings: [null, (k) => k.retiredLearnings(ACTOR, IN)],
	learned: [null, (k) => k.learned(ACTOR, IN)],
	map: [null, (k) => k.map(ACTOR, IN)],
	questions: [null, (k) => k.questions(ACTOR, IN)],
	review: [null, (k) => k.review(ACTOR, { ...IN, space: SPACE })],
	use: [null, (k) => k.use(ACTOR, IN)],
	evaluate: [null, (k) => k.evaluate(ACTOR, IN)],
	"sources.list": [
		null,
		(k) => k.sources(SPACE).list(ACTOR, { ...IN, may: MAY }),
	],
};

for (const [name, [need, request]] of Object.entries(requests)) {
	test(`${name} asks with its own actor and Space`, async () => {
		const { built, asked } = knowledge();
		await expect(request(built)).rejects.toBe(ASKED);
		built.close();
		expect(asked).toEqual([
			[ACTOR, need ? { spaceId: "space", need } : { spaceId: "space" }],
		]);
	});
}
