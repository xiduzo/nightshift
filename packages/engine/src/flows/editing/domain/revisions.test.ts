import { describe, expect, test } from "bun:test";
import {
	FLOW_DIFF_VERSION,
	FLOW_VERSION,
	flowSchema,
	singleAgentFlow,
} from "@nightshift/flows";
import {
	flowHistory,
	flowRevisionView,
	type HistoryReads,
	restorableFlow,
	revisionChanges,
	revisionNotFound,
	type StoredRevision,
} from "./revisions";

const flow = flowSchema.parse(
	singleAgentFlow({
		prompt: "Write",
		model: "sonnet",
		permissionMode: "acceptEdits",
	}),
);
const revision = {
	id: "r-1",
	at: 1,
	kind: "save",
	personId: "ada",
	deviceId: "laptop",
	flow,
};
const none = async () => new Map<string, string>();

function reads(
	revisions: StoredRevision[],
	current: string | null = null,
): HistoryReads<StoredRevision> {
	return {
		sources: async () => ({
			build: { json: flow, ...(current ? { revision: current } : {}) },
		}),
		revisions: async () => revisions,
		persons: async () => new Map([["ada", "Ada"]]),
		devices: none,
		notFound: () => new Error("gone"),
	};
}

const view = (
	revisions: StoredRevision[],
	revisionId: string,
	against?: string,
) =>
	flowRevisionView("build", reads(revisions, "r-1"), revisionChanges(), {
		revisionId,
		against,
	});

function edited(id: string, prompt: string): StoredRevision {
	const node = flow.nodes[0];
	return {
		...revision,
		id,
		flow: { ...flow, nodes: [{ ...node, prompt }, ...flow.nodes.slice(1)] },
	};
}

describe("the history of a flow", () => {
	test("each revision names who saved it, and the current one is marked", async () => {
		const items = await flowHistory(
			"build",
			reads([revision], "r-1"),
			revisionChanges(),
		);
		expect(items).toEqual([
			{
				id: "r-1",
				at: 1,
				kind: "save",
				person: { id: "ada", name: "Ada" },
				device: { id: "laptop", name: null },
				current: true,
				changes: null,
			},
		]);
		expect((await view([revision], "r-1")).diff).not.toBeNull();
	});

	test("a revision of an older format is listed, without a flow or a diff", async () => {
		const older = {
			...revision,
			id: "r-0",
			kind: "upgrade",
			flow: { ...flow, version: FLOW_VERSION - 1 },
		};
		const items = await flowHistory(
			"build",
			reads([older, revision], "r-1"),
			revisionChanges(),
		);
		expect(items.map(({ id, kind, changes }) => [id, kind, changes])).toEqual([
			["r-0", "upgrade", null],
			["r-1", "save", null],
		]);
		const one = await view([older, revision], "r-0");
		expect([one.revision.flow, one.diff]).toEqual([null, null]);
		expect(one.against.flow).toEqual(flow);
		expect((await view([older, revision], "r-1", "r-0")).diff).toBeNull();
	});

	test("a view shows the revision as the list shows it, with its flow and its diff", async () => {
		const revisions = [revision, edited("r-2", "Two"), edited("r-3", "Three")];
		const items = await flowHistory(
			"build",
			reads(revisions, "r-1"),
			revisionChanges(),
		);
		const shown = await view(revisions, "r-2", "r-3");
		const { flow: shownFlow, ...item } = shown.revision;
		expect(item).toEqual(items[1] as (typeof items)[number]);
		expect(item.changes).toMatchObject({ changed: 1, empty: false });
		expect(shownFlow).toEqual(revisions[1]?.flow as typeof shownFlow);
		expect(shown.against).toEqual({
			revisionId: "r-3",
			flow: revisions[2]?.flow as typeof flow,
		});
		expect(shown.diff?.nodes.changed).toHaveLength(1);
		await expect(view(revisions, "gone")).rejects.toThrow(
			revisionNotFound().message,
		);
		await expect(view(revisions, "r-2", "gone")).rejects.toThrow(
			revisionNotFound().message,
		);
	});

	test("the kept changes are the changes, after a revision moves and past the bound", async () => {
		const revisions = [
			revision,
			edited("r-2", "Two"),
			edited("r-3", "Two"),
			edited("r-4", "Four"),
		];
		const summaries = async (
			list: StoredRevision[],
			changes = revisionChanges(),
		) =>
			(await flowHistory("build", reads(list), changes)).map(
				(item) => item.changes,
			);
		const fresh = await summaries(revisions);
		expect(fresh.map((changes) => changes?.empty ?? null)).toEqual([
			null,
			false,
			true,
			false,
		]);
		const kept = revisionChanges(2);
		expect(await summaries(revisions, kept)).toEqual(fresh);
		expect(await summaries(revisions, kept)).toEqual(fresh);
		const moved = [revisions[0], revisions[2], revisions[1], revisions[3]];
		expect(await summaries(moved as StoredRevision[], kept)).toEqual(
			await summaries(moved as StoredRevision[]),
		);
	});

	test("a revision lists the changes its save kept, unless they were made against another revision or another diff", async () => {
		const kept = {
			added: 0,
			removed: 0,
			changed: 7,
			moved: 0,
			edges: 0,
			other: 0,
			empty: false,
		};
		const withKept = (before: string, version = FLOW_DIFF_VERSION) => [
			revision,
			{
				...edited("r-2", "Two"),
				changes: { version, before, summary: kept },
			},
		];
		const changesOf = async (list: StoredRevision[]) =>
			(await flowHistory("build", reads(list), revisionChanges()))[1]?.changes;
		const fresh = await changesOf([revision, edited("r-2", "Two")]);
		expect(fresh).toMatchObject({ changed: 1 });
		expect(await changesOf(withKept("r-1"))).toEqual(kept);
		expect(await changesOf(withKept("r-0"))).toEqual(fresh);
		expect(await changesOf(withKept("r-1", FLOW_DIFF_VERSION + 1))).toEqual(
			fresh,
		);
	});

	test("a flow that does not exist gives the refusal it is handed", async () => {
		const history = flowHistory(
			"gone",
			{ ...reads([]), sources: async () => ({}) },
			revisionChanges(),
		);
		await expect(history).rejects.toThrow("gone");
	});

	test("the words of a revision that is not there, or not a flow", () => {
		expect(revisionNotFound().kind).toBe("not-found");
		expect(revisionNotFound().message).toBe(
			"This revision does not exist. Open the flow's revisions again.",
		);
		expect(restorableFlow(revision)).toEqual(flow);
		expect(() => restorableFlow({ flow: { nodes: "no" } })).toThrow(
			"This revision is not a valid flow, so you cannot restore it.",
		);
		expect(() =>
			restorableFlow({ flow: { ...flow, version: FLOW_VERSION - 1 } }),
		).toThrow(
			"An older version of Night Shift made this flow. You cannot restore it.",
		);
	});
});
