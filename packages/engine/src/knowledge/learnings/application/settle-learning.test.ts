import { describe, expect, test } from "bun:test";
import { formatLearnings } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import { allowing } from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT } from "../../../contract";
import { inMemoryLearningsPorts } from "../adapters/out/in-memory-neighbours";
import { OF_FLOW, OF_NODE, PROJECT_FLOWS } from "../test-support";
import { settleLearning } from "./settle-learning";

/** The use case settleLearning, on in-memory adapters. Twins of "settle" in `learnings.test.ts`. */

const PROPOSED = "learnings/proposed/run-1.s1.md";
const TEXT = formatLearnings(["One.", "Two."], { runId: "run-1", isNew: true });

/** What a request refuses with, or null. */
const refusalOf = (work: Promise<unknown>) =>
	work.then(
		() => null,
		(error: unknown) => error,
	);

describe("settleLearning", () => {
	test("keep adds the file to the accepted learnings and takes it out of the proposed ones, in a hold", async () => {
		const ports = inMemoryLearningsPorts();
		ports.folder.put("p1", PROPOSED, TEXT);
		await settleLearning(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
			id: "run-1.s1.md",
			decision: "keep",
		});
		expect(ports.folder.read("p1", "learnings/accepted/run-1.s1.md")).toBe(
			TEXT,
		);
		expect(ports.folder.read("p1", PROPOSED)).toBeUndefined();
		expect(ports.sync.holds).toEqual(["hold p1", "done p1"]);
	});

	test("delete keeps nothing", async () => {
		const ports = inMemoryLearningsPorts();
		ports.folder.put("p1", PROPOSED, TEXT);
		await settleLearning(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
			id: "run-1.s1.md",
			decision: "delete",
		});
		expect([...ports.folder.files.keys()]).toEqual([]);
	});

	test("refuses a name that is no proposed learning, before it holds the folder", async () => {
		const ports = inMemoryLearningsPorts();
		const refusal = await refusalOf(
			settleLearning(ports)(NIGHT_SHIFT, {
				spaceId: "space-1",
				projectId: "p1",
				id: "../x.md",
				decision: "keep",
			}),
		);
		expect(refusal).toBeInstanceOf(Refusal);
		expect((refusal as Refusal).message).toBe(
			"This learning no longer waits. Someone kept or deleted it.",
		);
		expect(ports.sync.holds).toEqual([]);
	});

	test("waits to be fetched when the Space lists a file this folder does not have", async () => {
		const ports = inMemoryLearningsPorts();
		await ports.sync.publish("p1", PROPOSED, TEXT, 1, "nowhere");
		const refusal = await refusalOf(
			settleLearning(ports)(NIGHT_SHIFT, {
				spaceId: "space-1",
				projectId: "p1",
				id: "run-1.s1.md",
				decision: "keep",
			}),
		);
		expect((refusal as Refusal).kind).toBe("unavailable");
		expect(ports.sync.holds).toEqual(["hold p1", "done p1"]);
		const gone = await refusalOf(
			settleLearning(ports)(NIGHT_SHIFT, {
				spaceId: "space-1",
				projectId: "p1",
				id: "run-2.s1.md",
				decision: "keep",
			}),
		);
		expect((gone as Refusal).kind).toBe("not-found");
	});

	test("owners, admins and members may, and nobody else", async () => {
		const ports = inMemoryLearningsPorts();
		ports.folder.put("p1", PROPOSED, TEXT);
		expect(
			await ports.access.whoMay(
				"space-1",
				(actor) =>
					settleLearning(ports)(actor, {
						spaceId: "space-1",
						projectId: "p1",
						id: "run-1.s1.md",
						decision: "keep",
					}),
				() => ports.sync.holds,
			),
		).toEqual(allowing("owner", "admin", "member"));
	});

	const SCOPED = formatLearnings(
		[
			"Of the project.",
			{ text: "Of the flow.", scope: OF_FLOW },
			{ text: "Of the node.", scope: OF_NODE },
			{ text: "Of the flow too.", scope: OF_FLOW },
		],
		{ runId: "run-1", isNew: true },
	);
	const HEAD =
		"# Learnings of run run-1\n\nWhat the agents of run run-1 proposed to learn about this project.\n\n";

	test("keep puts each note in the folder of the scope it is proposed for, under the file's header", async () => {
		const ports = inMemoryLearningsPorts();
		ports.flows.sources.set("p1", PROJECT_FLOWS);
		ports.folder.put("p1", PROPOSED, SCOPED);
		await settleLearning(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
			id: "run-1.s1.md",
			decision: "keep",
		});
		const kept = (dir: string) =>
			ports.folder.read("p1", `learnings/accepted/${dir}run-1.s1.md`);
		expect(kept("")).toBe(`${HEAD}- Of the project.\n`);
		expect(kept("flows/nightly/")).toBe(
			`${HEAD}- Of the flow.\n- Of the flow too.\n`,
		);
		expect(kept("flows/nightly/nodes/review/fix/")).toBe(
			`${HEAD}- Of the node.\n`,
		);
		expect(ports.folder.read("p1", PROPOSED)).toBeUndefined();
	});

	test("keep with a scope puts every note there", async () => {
		const ports = inMemoryLearningsPorts();
		ports.flows.sources.set("p1", PROJECT_FLOWS);
		ports.folder.put("p1", PROPOSED, TEXT);
		await settleLearning(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
			id: "run-1.s1.md",
			decision: "keep",
			scope: OF_FLOW,
		});
		expect(
			ports.folder.read("p1", "learnings/accepted/flows/nightly/run-1.s1.md"),
		).toBe(`${HEAD}- One.\n- Two.\n`);
		expect(
			ports.folder.read("p1", "learnings/accepted/run-1.s1.md"),
		).toBeUndefined();
	});

	test("refuses a scope the project does not have: nothing is kept, and the file still waits", async () => {
		const ports = inMemoryLearningsPorts();
		ports.folder.put("p1", PROPOSED, SCOPED);
		const refusal = await refusalOf(
			settleLearning(ports)(NIGHT_SHIFT, {
				spaceId: "space-1",
				projectId: "p1",
				id: "run-1.s1.md",
				decision: "keep",
			}),
		);
		expect(refusal).toBeInstanceOf(Refusal);
		expect((refusal as Refusal).kind).toBe("invalid");
		expect([...ports.folder.files.keys()]).toEqual([`p1:${PROPOSED}`]);
		expect(ports.sync.holds).toEqual(["hold p1", "done p1"]);
	});
});
