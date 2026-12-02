import { expect, test } from "bun:test";

import { check, startWatch, type Watch } from "./watch";

const limits = { checkEveryMs: 15_000, staleAfterMs: 30_000 };

function checksAt(watch: Watch, times: number[]): boolean[] {
	let current = watch;
	return times.map((at) => {
		const result = check(current, at, limits);
		current = result.watch;
		return result.kill;
	});
}

test("a heartbeat that stops while the computer is awake kills the app after two stale checks", () => {
	const kills = checksAt(startWatch(0), [15_000, 30_000, 45_000, 60_000]);
	expect(kills).toEqual([false, false, false, true]);
});

test("short wakes while the lid is closed do not kill the app", () => {
	const kills = checksAt(
		startWatch(0),
		[15_000, 95_000, 110_000, 270_000, 285_000, 530_000],
	);
	expect(kills).toEqual([false, false, false, false, false, false]);
});

test("a heartbeat that stays away after the computer wakes still kills the app", () => {
	const kills = checksAt(
		startWatch(0),
		[15_000, 255_000, 270_000, 285_000, 300_000, 315_000],
	);
	expect(kills).toContain(true);
});
