import { afterEach, expect, test } from "bun:test";
import { commandNode } from "@nightshift/flows/testing";
import { act, cleanup, render } from "@testing-library/react";
import { ReactFlow, ReactFlowProvider, useStoreApi } from "@xyflow/react";
import type { FlowCanvasNode } from "./flow-node";
import { nodeTypes } from "./flow-node";
import { useOverviewZoom } from "./overview-text";

afterEach(cleanup);

const nodes: FlowCanvasNode[] = [
	{
		id: "fetch",
		type: "command",
		position: { x: 0, y: 0 },
		data: {
			node: { ...commandNode("fetch", { x: 0, y: 0 }), label: "Get the news" },
			isStart: true,
			issues: [],
		},
	},
];

const stores: ReturnType<typeof useStoreApi>[] = [];
function Zoom() {
	stores.push(useStoreApi());
	useOverviewZoom();
	return null;
}

function canvasAt(zoom: number) {
	const view = render(
		<ReactFlowProvider>
			<div style={{ width: 800, height: 600 }}>
				<ReactFlow nodes={nodes} nodeTypes={nodeTypes}>
					<Zoom />
				</ReactFlow>
			</div>
		</ReactFlowProvider>,
	);
	const store = stores.at(-1);
	if (!store) throw new Error("no store");
	act(() => store.setState({ transform: [0, 0, zoom] }));
	return view;
}

function shownTexts(root: HTMLElement): string[] {
	return [...root.querySelectorAll(".react-flow__node span")]
		.filter((span) => span.closest(".invisible") === null)
		.map((span) => span.textContent ?? "");
}

test("below the overview zoom a card shows only its name, sized by the zoom", () => {
	const view = canvasAt(0.32);
	expect(shownTexts(view.container)).toEqual(["fetch"]);
	const canvas = view.container.querySelector<HTMLElement>(".react-flow");
	expect(canvas?.style.getPropertyValue("--overview-zoom")).toBe("0.3");
});

test("above the overview zoom a card shows its full content", () => {
	const view = canvasAt(0.6);
	const texts = shownTexts(view.container);
	expect(texts).toContain("Get the news");
	expect(texts).toContain("success");
	expect(texts.filter((text) => text === "fetch")).toHaveLength(1);
});
