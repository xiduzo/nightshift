import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { SectionToEmbed } from "../../../../search-index";
import type { VectorIndexing } from "../../application/ports";
import type { KnowledgeMeaning } from "../../domain/meaning";

export type VectorIndexingUnderTest = {
	vectorIndexing: VectorIndexing;
	model: Pick<KnowledgeMeaning, "model" | "embeddings">;
	count(projectId: string): number;
	close(): Promise<void>;
};

const section = (path: string, text: string): SectionToEmbed => ({
	path,
	title: path,
	heading_path: "",
	text,
	section_id: `${path}:${text}`,
});

export function vectorIndexingContract(
	name: string,
	make: () => Promise<VectorIndexingUnderTest>,
): void {
	describe(`VectorIndexing contract: ${name}`, () => {
		let under: VectorIndexingUnderTest;
		beforeEach(async () => {
			under = await make();
		});
		afterEach(async () => {
			await under.close();
		});

		test("gives each section a vector", async () => {
			const { vectorIndexing, model } = under;
			await vectorIndexing.index("p1", model, [
				section("a.md", "A car."),
				section("b.md", "A kitten."),
			]);
			expect(under.count("p1")).toBe(2);
		});

		test("drops the vectors of the sections that went", async () => {
			const { vectorIndexing, model } = under;
			await vectorIndexing.index("p1", model, [
				section("a.md", "A car."),
				section("b.md", "A kitten."),
			]);
			await vectorIndexing.index("p1", model, [section("a.md", "A car.")]);
			expect(under.count("p1")).toBe(1);
		});

		test("keeps the projects apart", async () => {
			const { vectorIndexing, model } = under;
			await vectorIndexing.index("p1", model, [
				section("a.md", "A car."),
				section("b.md", "A kitten."),
			]);
			await vectorIndexing.index("p2", model, [section("a.md", "A car.")]);
			expect(under.count("p1")).toBe(2);
			expect(under.count("p2")).toBe(1);
		});
	});
}
