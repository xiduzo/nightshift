import { describe, expect, test } from "bun:test";
import {
	allowing,
	inMemoryAccess,
} from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT } from "../../../contract";
import { inMemoryKnowledgeDocuments } from "../../sync/adapters/out/in-memory-knowledge-documents";
import { setLearningMode } from "./set-learning-mode";

describe("setLearningMode", () => {
	test("chooses how the project learns from its runs", async () => {
		const documents = inMemoryKnowledgeDocuments();
		const mode = async (projectId: string) =>
			(await documents.open(projectId)).learningMode();
		const set = setLearningMode({
			access: inMemoryAccess(),
			documents,
		});
		await set(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
			mode: "off",
		});
		expect(await mode("p1")).toBe("off");
		await set(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
			mode: "ask",
		});
		expect(await mode("p1")).toBe("ask");
		expect(documents.changes).toEqual(["p1", "p1"]);
	});

	test("owners, admins and members may, and nobody else", async () => {
		const ports = {
			access: inMemoryAccess(),
			documents: inMemoryKnowledgeDocuments(),
		};
		expect(
			await ports.access.whoMay(
				"space-1",
				(actor) =>
					setLearningMode(ports)(actor, {
						spaceId: "space-1",
						projectId: "p1",
						mode: "off",
					}),
				() => ports.documents.changes,
			),
		).toEqual(allowing("owner", "admin", "member"));
	});
});
