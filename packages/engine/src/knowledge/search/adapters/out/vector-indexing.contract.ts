import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { SectionsToEmbed } from "../../../../search-index";
import type { VectorIndexing } from "../../application/ports";
import type { KnowledgeMeaning } from "../../domain/meaning";

type SectionToEmbed = SectionsToEmbed["sections"][number];

export type VectorIndexingUnderTest = {
	vectorIndexing: VectorIndexing;
	model: Pick<KnowledgeMeaning, "model" | "embeddings">;
	count(projectId: string): number;
	embedded(): number;
	close(): Promise<void>;
};

const section = (path: string, text: string): SectionToEmbed => ({
	path,
	title: path,
	heading_path: "",
	text,
	section_id: `${path}:${text}`,
});

const change = (
	sections: SectionToEmbed[],
	more: Partial<SectionsToEmbed> = {},
): SectionsToEmbed => ({
	whole: false,
	files: [...new Set(sections.map((s) => s.path))].map((path) => ({
		path,
		sha256: `sha-${path}`,
	})),
	gone: [],
	sections,
	round: 1,
	...more,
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
			await vectorIndexing.index(
				"p1",
				model,
				change([section("a.md", "A car."), section("b.md", "A kitten.")], {
					whole: true,
				}),
			);
			expect(under.count("p1")).toBe(2);
			expect(under.embedded()).toBe(2);
		});

		test("a whole round drops the vectors of every section not in it", async () => {
			const { vectorIndexing, model } = under;
			await vectorIndexing.index(
				"p1",
				model,
				change([section("a.md", "A car."), section("b.md", "A kitten.")], {
					whole: true,
				}),
			);
			await vectorIndexing.index(
				"p1",
				model,
				change([section("a.md", "A car.")], { whole: true }),
			);
			expect(under.count("p1")).toBe(1);
			expect(under.embedded()).toBe(2);
		});

		test("a changed file gets new vectors for its new sections only, and the other files keep theirs", async () => {
			const { vectorIndexing, model } = under;
			await vectorIndexing.index(
				"p1",
				model,
				change(
					[
						section("a.md", "A car."),
						section("a.md", "A cat."),
						section("b.md", "A kitten."),
					],
					{ whole: true },
				),
			);
			await vectorIndexing.index(
				"p1",
				model,
				change([section("a.md", "A car."), section("a.md", "Money.")]),
			);
			expect(under.count("p1")).toBe(3);
			expect(under.embedded()).toBe(4);
		});

		test("a changed file without sections and a file that went lose their vectors", async () => {
			const { vectorIndexing, model } = under;
			await vectorIndexing.index(
				"p1",
				model,
				change(
					[
						section("a.md", "A car."),
						section("b.md", "A kitten."),
						section("c.md", "Money."),
					],
					{ whole: true },
				),
			);
			await vectorIndexing.index(
				"p1",
				model,
				change([], {
					files: [{ path: "a.md", sha256: "sha-empty" }],
					gone: ["b.md"],
				}),
			);
			expect(under.count("p1")).toBe(1);
		});

		test("keeps the projects apart", async () => {
			const { vectorIndexing, model } = under;
			await vectorIndexing.index(
				"p1",
				model,
				change([section("a.md", "A car."), section("b.md", "A kitten.")], {
					whole: true,
				}),
			);
			await vectorIndexing.index(
				"p2",
				model,
				change([section("a.md", "A car.")], { whole: true }),
			);
			expect(under.count("p1")).toBe(2);
			expect(under.count("p2")).toBe(1);
		});
	});
}
