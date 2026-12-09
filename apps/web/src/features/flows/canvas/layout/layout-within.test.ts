import { describe, expect, test } from "bun:test";
import type { ElkNode } from "elkjs/lib/elk-api.js";
import type { Elk } from "./elk";
import { LayoutStopped, layoutWithin } from "./layout-within";

const laid: ElkNode = { id: "root", children: [] };

function fakeElk(answer: "now" | "never") {
	const stops: number[] = [];
	const elk: Elk = {
		layout: () =>
			answer === "now" ? Promise.resolve(laid) : new Promise(() => {}),
		stop: () => stops.push(1),
	};
	return { elk, stops };
}

const reasonOf = (work: Promise<unknown>) =>
	work.then(
		() => "finished",
		(error: unknown) =>
			error instanceof LayoutStopped ? error.reason : "failed",
	);

describe("layoutWithin", () => {
	test("gives the layout when it finishes in time", async () => {
		const { elk, stops } = fakeElk("now");
		const result = await layoutWithin(elk, (layout) => layout(laid), {
			signal: new AbortController().signal,
			budgetMs: 1000,
		});
		expect(result).toBe(laid);
		expect(stops).toHaveLength(0);
	});

	test("stops the layout when the person cancels it", async () => {
		const { elk, stops } = fakeElk("never");
		const controller = new AbortController();
		const work = layoutWithin(elk, (layout) => layout(laid), {
			signal: controller.signal,
			budgetMs: 60_000,
		});
		controller.abort();
		expect(await reasonOf(work)).toBe("cancelled");
		expect(stops).toHaveLength(1);
	});

	test("stops the layout when it runs past its time", async () => {
		const { elk, stops } = fakeElk("never");
		const work = layoutWithin(elk, (layout) => layout(laid), {
			signal: new AbortController().signal,
			budgetMs: 5,
		});
		expect(await reasonOf(work)).toBe("too-slow");
		expect(stops).toHaveLength(1);
	});

	test("keeps a finished layout when a cancel comes late", async () => {
		const { elk, stops } = fakeElk("now");
		const controller = new AbortController();
		const work = layoutWithin(elk, (layout) => layout(laid), {
			signal: controller.signal,
			budgetMs: 1000,
		});
		expect(await reasonOf(work)).toBe("finished");
		controller.abort();
		expect(stops).toHaveLength(0);
	});
});
