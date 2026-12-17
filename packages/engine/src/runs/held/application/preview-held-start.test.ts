import { expect, test } from "bun:test";
import { HOUR_MS } from "@nightshift/time";
import { heldGround, T0 } from "../test-support";
import { previewHeldStart } from "./preview-held-start";

test("the preview names the hour a start would wait for, without holding it", async () => {
	const ground = await heldGround();
	const ada = ground.access.as("member", ground.spaceId);
	const preview = previewHeldStart(ground.ports);
	const request = { spaceId: ground.spaceId, waitMinutes: 360 };
	const window = { from: T0, until: T0 + 6 * HOUR_MS };
	expect(await preview(ada, request)).toEqual({
		pick: null,
		window,
		hours: [],
		years: null,
	});
	const hour = {
		at: T0 + HOUR_MS,
		share: 48,
		sun: 18,
		wind: 30,
		cleaner: true,
	};
	ground.ports.hours.picks({
		at: hour.at,
		share: 48,
		source: "forecast",
		now: false,
	});
	ground.ports.hours.forecasts([hour]);
	const result = await preview(ada, request);
	expect(result.pick).toEqual({
		at: hour.at,
		share: 48,
		source: "forecast",
		now: false,
	});
	expect(result.hours).toHaveLength(24);
	expect(result.hours[1]).toEqual({
		at: hour.at,
		forecast: { share: 48, sun: 18, wind: 30, cleaner: true },
		usual: null,
	});
	expect(result.hours[2]?.forecast).toBeNull();
	expect(await preview(ada, { ...request, stopAt: T0 })).toMatchObject({
		pick: null,
		hours: [],
	});
	expect(await ground.ports.log.open()).toEqual([]);
});

test("the chart shows a day of hours from just before a later start, with the usual share when there is no forecast yet", async () => {
	const ground = await heldGround();
	const ada = ground.access.as("member", ground.spaceId);
	const preview = previewHeldStart(ground.ports);
	ground.ports.hours.forecasts([
		{ at: T0 + 4 * HOUR_MS, share: 30, sun: 10, wind: 20, cleaner: false },
	]);
	const usual = { usual: 32, low: 19, high: 46 };
	ground.ports.hours.usuallyIs(usual);
	const result = await preview(ada, {
		spaceId: ground.spaceId,
		waitMinutes: 120,
		from: T0 + 4 * HOUR_MS,
	});
	expect(result.window).toEqual({
		from: T0 + 4 * HOUR_MS,
		until: T0 + 6 * HOUR_MS,
	});
	expect(result.hours[0]?.at).toBe(T0 + 3 * HOUR_MS);
	expect(result.hours).toHaveLength(24);
	expect(result.hours[0]).toEqual({
		at: T0 + 3 * HOUR_MS,
		forecast: null,
		usual,
	});
	expect(result.hours[1]?.forecast?.share).toBe(30);
	expect(result.years).toEqual({ first: 2016, last: 2025 });
});
