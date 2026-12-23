import { afterEach, expect, test } from "bun:test";
import { TooltipProvider } from "@nightshift/ui/components/tooltip";
import { cleanup, render } from "@testing-library/react";
import type { StepSummary } from "@/shared/api";
import { StepBar } from "./step-bar";

afterEach(cleanup);

const step = (id: string, extra: Partial<StepSummary> = {}): StepSummary =>
	({
		id,
		nodeId: id,
		scope: null,
		startedAt: 1_000,
		endedAt: null,
		error: null,
		gate: null,
		...extra,
	}) as StepSummary;

const labels = (container: HTMLElement) =>
	[...container.querySelectorAll("button")].map((button) =>
		button.getAttribute("aria-label"),
	);

function bar(steps: StepSummary[], onShowStep: (id: string) => void) {
	return (
		<TooltipProvider>
			<StepBar steps={steps} ahead={0} live={false} onShowStep={onShowStep} />
		</TooltipProvider>
	);
}

test("the bar shows the new state of a step, and a step that starts", () => {
	const show = () => {};
	const search = step("search", { endedAt: 61_000 });
	const view = render(bar([search, step("write")], show));
	expect(labels(view.container)).toEqual([
		"search · done · 1m 00s",
		expect.stringContaining("write · works now"),
	]);

	view.rerender(
		bar(
			[
				search,
				step("write", { endedAt: 31_000, error: "It stopped." }),
				step("check", { endedAt: 2_000 }),
			],
			show,
		),
	);

	expect(labels(view.container)).toEqual([
		"search · done · 1m 00s",
		"write · failed · 30s",
		"check · done · 1s",
	]);
});
