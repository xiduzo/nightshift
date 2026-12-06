import { describe, expect, test } from "bun:test";
import type { SyncedDocuments } from "@nightshift/engine";
import { catchUpOnDemand, shareOnDemand } from "./on-demand";

type OnDemandPeer = Parameters<SyncedDocuments["shareOnDemand"]>[0];

const SPACES: Record<string, string> = {
	"flows-history:shop": "team",
	"flows-history:home": "personal",
};

function shared(inStep: (name: string) => boolean) {
	const checked: string[] = [];
	let peer: OnDemandPeer | null = null;
	shareOnDemand({
		documents: {
			shareOnDemand: (next) => {
				peer = next;
			},
			documentOf: async (name) =>
				SPACES[name]
					? { kind: "flows", spaceId: SPACES[name] as string }
					: null,
		},
		hostOf: async (spaceId) => (spaceId === "team" ? "studio" : null),
		link: (hostId) =>
			hostId === "studio"
				? {
						check: () => checked.push(hostId),
						inStep: async ([name]) => inStep(name as string),
					}
				: undefined,
	});
	if (!peer) throw new Error("Nothing was shared.");
	return { peer: peer as OnDemandPeer, checked };
}

describe("a document that opens on demand", () => {
	test("asks the link of its Space's Host to list it again when it opens or closes", async () => {
		const { peer, checked } = shared(() => true);
		peer.changed("flows-history:shop");
		peer.changed("flows-history:home");
		await Bun.sleep(5);
		expect(checked).toEqual(["studio"]);
	});

	test("counts as unsent until the Host of its Space is in step with it", async () => {
		let synced = false;
		const { peer } = shared(() => synced);
		expect(await peer.unsent("flows-history:shop")).toBe(true);
		expect(await peer.unsent("flows-history:home")).toBe(false);
		synced = true;
		expect(await peer.unsent("flows-history:shop")).toBe(false);
	});
});

describe("the catch-up after a start", () => {
	test("holds each document of the Host's Spaces in turn until the Host is in step, once", async () => {
		const steps: string[] = [];
		let done = false;
		const stop = new AbortController();
		const caughtUp = catchUpOnDemand({
			documents: {
				onDemandOf: async (spaceId) => [`flows-history:${spaceId}-a`],
				hold: async (name) => {
					steps.push(`hold ${name}`);
					return {
						document: {} as never,
						release: (options) =>
							steps.push(`release ${name} ${options?.soon}`),
					};
				},
			},
			spaces: async () => ["team", "shop"],
			link: {
				inStep: async ([name]) => {
					steps.push(`in step ${name}`);
					return true;
				},
			},
			done: () => done,
			finished: () => {
				done = true;
			},
		});
		const first = caughtUp({} as never, stop.signal);
		await Bun.sleep(5);
		stop.abort();
		await first;
		expect(steps).toEqual([
			"hold flows-history:team-a",
			"in step flows-history:team-a",
			"release flows-history:team-a true",
			"hold flows-history:shop-a",
			"in step flows-history:shop-a",
			"release flows-history:shop-a true",
		]);
		const again = new AbortController();
		again.abort();
		await caughtUp({} as never, again.signal);
		expect(steps).toHaveLength(6);
	});
});
