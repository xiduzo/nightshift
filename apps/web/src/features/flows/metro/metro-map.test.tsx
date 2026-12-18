import { afterEach, describe, expect, test } from "bun:test";
import { flowSchema, newFlow } from "@nightshift/flows";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { BotIcon } from "lucide-react";
import { type MetroBuilder, MetroMap } from "./metro-map";
import type { Ghost } from "./metro-model";

const at = { x: 0, y: 0 };
const flow = flowSchema.parse({
	...newFlow(),
	start: "list",
	nodes: [
		{
			id: "list",
			label: "List work",
			type: "command",
			command: "true",
			position: at,
		},
		{
			id: "report",
			label: "Report",
			type: "end",
			status: "done",
			position: at,
		},
	],
	edges: [{ id: "e", from: "list", outcome: "pass", to: "report" }],
});

function mapOf(onSelect: (id: string) => void = () => {}) {
	return render(<MetroMap flow={flow} selected={null} onSelect={onSelect} />);
}

afterEach(cleanup);

describe("the route map", () => {
	test("the map takes the pointer, so its stations do", () => {
		const view = mapOf();
		const node = view.container.querySelector<HTMLElement>(".react-flow__node");
		expect(node?.style.pointerEvents).toBe("all");
	});

	test("pointing at a station says what comes next", () => {
		mapOf();
		fireEvent.pointerEnter(screen.getByRole("button", { name: /List work/ }));
		expect(screen.getByText("After List work: 1 way to end.")).toBeTruthy();
	});

	test("the lines always move, and faster after the station you point at", () => {
		const runs: {
			playbackRate: number;
			updatePlaybackRate: (rate: number) => void;
			cancel: () => void;
		}[] = [];
		const animate = Element.prototype.animate;
		Element.prototype.animate = function fake() {
			const run = {
				playbackRate: 1,
				updatePlaybackRate(rate: number) {
					run.playbackRate = rate;
				},
				cancel() {},
			};
			runs.push(run);
			return run as unknown as Animation;
		};
		try {
			mapOf();
			expect(runs.length).toBeGreaterThan(0);
			expect(runs.every((run) => run.playbackRate === 1)).toBe(true);
			fireEvent.pointerEnter(screen.getByRole("button", { name: /List work/ }));
			expect(runs.some((run) => run.playbackRate > 1)).toBe(true);
		} finally {
			Element.prototype.animate = animate;
		}
	});

	test("a click on a station opens its settings", () => {
		let picked = "";
		mapOf((id) => {
			picked = id;
		});
		fireEvent.click(screen.getByRole("button", { name: /List work/ }));
		expect(picked).toBe("list");
	});
});

function builderOf(placed: { ghost: Ghost; key: string }[]): MetroBuilder {
	const choice = (key: string, family: "do" | "decide" | "compose") => ({
		key,
		family,
		label: key,
		icon: BotIcon,
		kit: false,
		blurb: "",
	});
	return {
		choices: [
			choice("agent", "do"),
			choice("gate", "decide"),
			choice("branch", "decide"),
			choice("end", "compose"),
		],
		recent: ["branch"],
		others: [],
		place: (ghost, key) => placed.push({ ghost, key }),
	};
}

function buildMap(placed: { ghost: Ghost; key: string }[]) {
	return render(
		<MetroMap
			flow={flow}
			selected={null}
			onSelect={() => {}}
			builder={builderOf(placed)}
		/>,
	);
}

describe("adding stations", () => {
	test("an outcome with no line yet shows a dashed station", () => {
		buildMap([]);
		expect(
			screen.getByRole("button", {
				name: "Add a step after List work, for fail",
			}),
		).toBeTruthy();
	});

	test("without a way to build, the map shows no dashed stations", () => {
		mapOf();
		expect(screen.queryByRole("button", { name: /Add a step/ })).toBeNull();
	});

	test("press, move toward Decide and let go adds the Decide node used last", () => {
		const placed: { ghost: Ghost; key: string }[] = [];
		buildMap(placed);
		fireEvent.pointerDown(
			screen.getByRole("button", { name: /Add a step after List work/ }),
			{ button: 0 },
		);
		act(() => {
			window.dispatchEvent(
				new MouseEvent("pointermove", { clientX: 87, clientY: -50 }),
			);
		});
		act(() => {
			window.dispatchEvent(new MouseEvent("pointerup"));
		});
		expect(placed).toEqual([
			{ ghost: { from: "list", outcome: "fail" }, key: "branch" },
		]);
	});

	test("a drag from a station adds a step after it, on its first outcome", () => {
		const placed: { ghost: Ghost; key: string }[] = [];
		buildMap(placed);
		fireEvent.pointerDown(screen.getByRole("button", { name: "List work" }), {
			button: 0,
			clientX: 0,
			clientY: 0,
		});
		act(() => {
			window.dispatchEvent(
				new MouseEvent("pointermove", { clientX: 20, clientY: 0 }),
			);
		});
		act(() => {
			window.dispatchEvent(
				new MouseEvent("pointermove", { clientX: 87, clientY: -50 }),
			);
		});
		act(() => {
			window.dispatchEvent(new MouseEvent("pointerup"));
		});
		expect(placed).toEqual([
			{ ghost: { from: "list", outcome: "pass" }, key: "branch" },
		]);
	});

	test("holding still on a station shows where the new step goes", async () => {
		buildMap([]);
		fireEvent.pointerDown(screen.getByRole("button", { name: "List work" }), {
			button: 0,
		});
		await act(() => new Promise((done) => setTimeout(done, 350)));
		const ring = screen.getByRole("dialog", { name: "Add a station" });
		expect(ring.textContent).toContain("List workpassnew stepReport");
		act(() => {
			window.dispatchEvent(new MouseEvent("pointerup"));
		});
	});

	test("the ring opens with a guess, and Enter takes it", () => {
		const placed: { ghost: Ghost; key: string }[] = [];
		buildMap(placed);
		fireEvent.click(
			screen.getByRole("button", { name: /Add a step after List work/ }),
			{ detail: 0 },
		);
		const ring = screen.getByRole("dialog", { name: "Add a station" });
		expect(ring.textContent).toContain("SuggestedendEnter takes it");
		fireEvent.keyDown(window, { key: "Enter" });
		expect(placed.map((each) => each.key)).toEqual(["end"]);
	});

	test("once you point at a family, Enter adds what you point at, not the guess", () => {
		const placed: { ghost: Ghost; key: string }[] = [];
		buildMap(placed);
		fireEvent.click(
			screen.getByRole("button", { name: /Add a step after List work/ }),
			{ detail: 0 },
		);
		const ring = screen.getByRole("dialog", { name: "Add a station" });
		fireEvent.pointerMove(ring, { clientX: 87, clientY: -50 });
		fireEvent.pointerMove(ring, { clientX: 4, clientY: 4 });
		expect(ring.textContent).not.toContain("Enter takes it");
		fireEvent.keyDown(window, { key: "Enter" });
		expect(placed.map((each) => each.key)).toEqual(["branch"]);
	});

	test("with a family open, a letter adds its node type", () => {
		const placed: { ghost: Ghost; key: string }[] = [];
		buildMap(placed);
		fireEvent.click(
			screen.getByRole("button", { name: /Add a step after List work/ }),
			{ detail: 0 },
		);
		fireEvent.keyDown(window, { key: "2" });
		fireEvent.keyDown(window, { key: "g" });
		expect(placed.map((each) => each.key)).toEqual(["gate"]);
	});

	test("from the keys, a number picks the family and Enter adds it", () => {
		const placed: { ghost: Ghost; key: string }[] = [];
		buildMap(placed);
		fireEvent.click(
			screen.getByRole("button", { name: /Add a step after List work/ }),
			{ detail: 0 },
		);
		const ring = screen.getByRole("dialog", { name: "Add a station" });
		expect(ring.textContent).toContain("List workfailnew step");
		fireEvent.keyDown(window, { key: "4" });
		fireEvent.keyDown(window, { key: "Enter" });
		expect(placed.map((each) => each.key)).toEqual(["end"]);
		expect(screen.queryByRole("dialog", { name: "Add a station" })).toBeNull();
	});
});
