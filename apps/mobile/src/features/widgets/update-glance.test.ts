import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { GlanceSnapshot } from "@nightshift/client";

let failure: Error | null = null;
const shownProps: unknown[] = [];
mock.module("./home-widget", () => ({
	showOnHomeScreen(props: unknown) {
		if (failure) throw failure;
		shownProps.push(props);
	},
}));

const { updateGlance } = await import("./update-glance");

const snapshot = (now: number): GlanceSnapshot => ({
	now,
	nowText: `${now} things need you now`,
	items: [],
	laterText: "",
});

afterEach(() => {
	failure = null;
	shownProps.length = 0;
	updateGlance(null);
	shownProps.length = 0;
});

describe("the home screen widget", () => {
	test("a build without the widget module stays quiet", () => {
		const reported = spyOn(console, "error").mockImplementation(() => {});
		try {
			failure = new Error("Cannot find native module 'ExpoWidgets'");
			expect(() => updateGlance(snapshot(1))).not.toThrow();
			expect(reported).not.toHaveBeenCalled();
		} finally {
			reported.mockRestore();
		}
	});

	test("any other failure of the widget update is reported", () => {
		const reported = spyOn(console, "error").mockImplementation(() => {});
		try {
			const broken = new Error("the widget broke");
			failure = broken;
			updateGlance(snapshot(2));
			expect(reported.mock.calls.map((call) => call.at(-1))).toEqual([broken]);
		} finally {
			reported.mockRestore();
		}
	});
});
