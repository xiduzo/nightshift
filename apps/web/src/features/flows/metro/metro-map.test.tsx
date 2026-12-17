import { afterEach, describe, expect, test } from "bun:test";
import { flowSchema, newFlow } from "@nightshift/flows";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MetroMap } from "./metro-map";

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

	test("a click on a station opens its settings", () => {
		let picked = "";
		mapOf((id) => {
			picked = id;
		});
		fireEvent.click(screen.getByRole("button", { name: /List work/ }));
		expect(picked).toBe("list");
	});
});
