import { describe, expect, test } from "bun:test";
import type { SyncedDocuments } from "@nightshift/engine";
import { catchUpOnDemand, shareOnDemand } from "./on-demand";

type OnDemandPeer = Parameters<SyncedDocuments["shareOnDemand"]>[0];

const SPACES: Record<string, string> = {
	"flows-history:shop": "team",
	"flows-history:home": "personal",
};

function shared(
	inStep: (name: string) => boolean,
	status: "online" | "offline" = "online",
) {
	const checked: string[] = [];
	const asked: string[] = [];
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
						inStep: async ([name]) => {
							asked.push(name as string);
							return inStep(name as string);
						},
						state: () => ({ status, address: null, since: 0 }),
					}
				: undefined,
	});
	if (!peer) throw new Error("Nothing was shared.");
	return { peer: peer as OnDemandPeer, checked, asked };
}

describe("a document that opens on demand", () => {
	test("asks the link of its Space's Host once to list it again when a few open or close together", async () => {
		const { peer, checked } = shared(() => true);
		peer.changed("flows-history:shop");
		peer.changed("flows-history:shop");
		peer.changed("flows-history:home");
		await Bun.sleep(100);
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

	test("settles with the Host of its Space only while the link is online", async () => {
		const online = shared(() => true);
		await online.peer.settle("flows-history:shop");
		await online.peer.settle("flows-history:home");
		expect(online.asked).toEqual(["flows-history:shop"]);
		const offline = shared(() => true, "offline");
		await offline.peer.settle("flows-history:shop");
		expect(offline.asked).toEqual([]);
	});
});

function catchUp(options: {
	names: Record<string, string[]>;
	inStep?: (names: readonly string[]) => boolean;
	hold?: (name: string) => void;
}) {
	const steps: string[] = [];
	let epoch = "first";
	const run = catchUpOnDemand({
		documents: {
			onDemandOf: async (spaceId) => options.names[spaceId] ?? [],
			hold: async (name) => {
				options.hold?.(name);
				steps.push(`hold ${name}`);
				return {
					document: {} as never,
					release: (released) =>
						steps.push(
							`release ${name}${released?.soon ? " soon" : ""}${released?.unsent ? " unsent" : ""}`,
						),
				};
			},
		},
		spaces: async () => Object.keys(options.names),
		link: {
			epoch: () => epoch,
			inStep: async (names) => {
				steps.push(`in step ${names.join(" ")}`);
				return options.inStep?.(names) ?? true;
			},
		},
	});
	const online = async (hostEpoch = "first") => {
		epoch = hostEpoch;
		const stop = new AbortController();
		const running = run({} as never, stop.signal);
		await Bun.sleep(5);
		stop.abort();
		await running;
	};
	return { steps, online };
}

describe("the catch-up when the link comes online", () => {
	test("holds the documents of the Host's Spaces a few at a time until the Host is in step", async () => {
		const { steps, online } = catchUp({
			names: { team: ["a", "b", "c"], shop: ["d", "e"] },
		});
		await online();
		expect(steps).toEqual([
			"hold a",
			"hold b",
			"hold c",
			"hold d",
			"in step a b c d",
			"release a soon",
			"release b soon",
			"release c soon",
			"release d soon",
			"hold e",
			"in step e",
			"release e soon",
		]);
	});

	test("is skipped when the link comes online again to the same Host that has it all", async () => {
		const { steps, online } = catchUp({ names: { team: ["a"] } });
		await online();
		await online();
		expect(steps.filter((step) => step.startsWith("hold"))).toEqual(["hold a"]);
	});

	test("runs again when the Host started again, so a Host that lost data gets it back", async () => {
		const { steps, online } = catchUp({ names: { team: ["a"] } });
		await online("first");
		await online("second");
		expect(steps.filter((step) => step.startsWith("hold"))).toEqual([
			"hold a",
			"hold a",
		]);
	});

	test("runs again when the Spaces of the Host changed", async () => {
		const names: Record<string, string[]> = { team: ["a"] };
		const { steps, online } = catchUp({ names });
		await online();
		names.shop = ["b"];
		await online();
		expect(steps.filter((step) => step.startsWith("hold"))).toEqual([
			"hold a",
			"hold a",
			"hold b",
		]);
	});

	test("runs again after a catch-up whose Host did not get in step", async () => {
		let inStep = false;
		const { steps, online } = catchUp({
			names: { team: ["a"] },
			inStep: () => inStep,
		});
		await online();
		inStep = true;
		await online();
		expect(steps.filter((step) => step.startsWith("hold"))).toEqual([
			"hold a",
			"hold a",
		]);
	});

	test("runs again after a catch-up that did not finish", async () => {
		let broken = true;
		const { steps, online } = catchUp({
			names: { team: ["a"] },
			hold: () => {
				if (broken) throw new Error("broken history");
			},
		});
		await online();
		broken = false;
		await online();
		expect(steps).toEqual(["hold a", "in step a", "release a soon"]);
	});

	test("keeps a document that did not get in step open until the Host has it", async () => {
		const { steps, online } = catchUp({
			names: { team: ["a", "b"] },
			inStep: (names) => !names.includes("b"),
		});
		await online();
		expect(steps).toContain("release a soon");
		expect(steps).toContain("release b unsent");
	});

	test("skips a document that does not open and goes on with the others", async () => {
		const { steps, online } = catchUp({
			names: { team: ["a", "b"] },
			hold: (name) => {
				if (name === "a") throw new Error("broken history");
			},
		});
		await online();
		expect(steps).toEqual(["hold b", "in step b", "release b soon"]);
	});
});
