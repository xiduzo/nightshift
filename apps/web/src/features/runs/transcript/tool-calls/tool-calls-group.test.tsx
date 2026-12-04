import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import type { ToolItem } from "../transcript-items";
import { ToolCallsGroup } from "./tool-calls-group";

afterEach(cleanup);

function call(id: string, result: string): ToolItem {
	return {
		kind: "tool",
		key: id,
		sessionId: null,
		at: 1,
		toolCallId: id,
		name: "say",
		connection: "tracker",
		hasInput: false,
		result,
	};
}

describe("a row inside an open group", () => {
	test("stays open when a new batch adds a call to the group", () => {
		const first = [call("a", "First answer."), call("b", "Second answer.")];
		const { container, rerender } = render(
			<ToolCallsGroup items={first} running={false} />,
		);
		fireEvent.click(screen.getAllByRole("button")[0] as HTMLElement);
		fireEvent.click(screen.getAllByRole("button")[2] as HTMLElement);
		expect(container.textContent).toContain("Second answer.");
		expect(container.textContent).not.toContain("First answer.");

		rerender(
			<ToolCallsGroup
				items={[...first, call("c", "Third answer.")]}
				running={false}
			/>,
		);

		expect(container.textContent).toContain("Second answer.");
		expect(container.textContent).not.toContain("First answer.");
		expect(container.textContent).not.toContain("Third answer.");
	});
});
