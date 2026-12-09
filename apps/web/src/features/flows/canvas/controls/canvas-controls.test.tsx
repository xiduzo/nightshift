import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { ReactFlowProvider } from "@xyflow/react";
import { CanvasControls } from "./canvas-controls";

afterEach(cleanup);

function controls(laying: boolean) {
	const clicks: string[] = [];
	const view = render(
		<ReactFlowProvider>
			<CanvasControls
				laying={laying}
				onAutoLayout={() => clicks.push("lay out")}
				onCancelLayout={() => clicks.push("cancel")}
			/>
		</ReactFlowProvider>,
	);
	return { view, clicks };
}

describe("CanvasControls", () => {
	test("starts auto layout from its button", () => {
		const { view, clicks } = controls(false);
		fireEvent.click(view.getByRole("button", { name: "Auto layout" }));
		expect(clicks).toEqual(["lay out"]);
	});

	test("shows progress while it lays out, and the same button cancels it", () => {
		const { view, clicks } = controls(true);
		expect(view.queryByRole("button", { name: "Auto layout" })).toBeNull();
		const cancel = view.getByRole("button", { name: "Cancel auto layout" });
		expect(cancel.querySelector('[data-slot="spinner"]')).not.toBeNull();
		fireEvent.click(cancel);
		expect(clicks).toEqual(["cancel"]);
	});
});
