import { afterEach, expect, test } from "bun:test";
import type { KeptNote } from "@nightshift/client";
import { TooltipProvider } from "@nightshift/ui/components/tooltip";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { KeptRow } from "./note-rows";

afterEach(cleanup);

const note = (more: Partial<KeptNote>) =>
	({
		id: "n1",
		file: "learnings/accepted/n1.md",
		text: "The source closes at night.",
		scope: { kind: "project" },
		origin: "told",
		by: "Robin",
		how: "told",
		day: "2026-11-02",
		given: 3,
		doubt: null,
		helped: 0,
		wrong: 0,
		seenAgain: 0,
		lastChange: null,
		effects: [],
		mayDecide: true,
		...more,
	}) as unknown as KeptNote;

const row = (
	kept: KeptNote,
	more: {
		retiring?: boolean;
		onRetire?: (note: KeptNote) => void;
		onMove?: (note: KeptNote) => void;
	} = {},
) => (
	<TooltipProvider>
		<KeptRow
			note={kept}
			flows={undefined}
			mode="ask"
			retiring={more.retiring ?? false}
			onRetire={more.onRetire ?? (() => {})}
			onMove={more.onMove ?? (() => {})}
		/>
	</TooltipProvider>
);

test("a kept note shows its new facts when the note changes", () => {
	const view = render(row(note({})));
	expect(view.container.textContent).toContain(
		"3 steps got it in the last 30 days",
	);

	view.rerender(row(note({ given: 4, helped: 2 })));

	expect(view.container.textContent).toContain(
		"4 steps got it in the last 30 days",
	);
	expect(view.container.textContent).toContain("Helped 2 times");
});

test("Retire note and Move note name the note of the row, and the button waits while the note retires", () => {
	const kept = note({});
	const retired: KeptNote[] = [];
	const moved: KeptNote[] = [];
	const actions = {
		onRetire: (n: KeptNote) => retired.push(n),
		onMove: (n: KeptNote) => moved.push(n),
	};
	const view = render(row(kept, actions));

	fireEvent.click(view.getByRole("button", { name: "Retire note" }));
	fireEvent.click(view.getByRole("button", { name: "Move note" }));
	expect(retired).toEqual([kept]);
	expect(moved).toEqual([kept]);

	view.rerender(row(kept, { ...actions, retiring: true }));
	expect(
		view.getByRole("button", { name: "Retire note" }).hasAttribute("disabled"),
	).toBe(true);
});
