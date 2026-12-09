import { describe, expect, test } from "bun:test";
import { folderChecks } from "./folder-checks";

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function heldCheck() {
	const ends: (() => void)[] = [];
	let started = 0;
	return {
		check: () =>
			new Promise<void>((resolve) => {
				started += 1;
				ends.push(resolve);
			}),
		started: () => started,
		end: async () => {
			ends.shift()?.();
			await tick();
		},
	};
}

describe("folderChecks", () => {
	test("asks during a check run one more check after it, not one each", async () => {
		const checks = folderChecks();
		const held = heldCheck();
		checks.start("p1", held.check);
		checks.start("p1", held.check);
		checks.start("p1", held.check);
		expect(held.started()).toBe(1);
		await held.end();
		expect(held.started()).toBe(2);
		await held.end();
		expect(held.started()).toBe(2);
		checks.start("p1", held.check);
		expect(held.started()).toBe(3);
	});

	test("each project has its own check, and a failed check does not block the next", async () => {
		const checks = folderChecks();
		let runs = 0;
		checks.start("p1", async () => {
			runs += 1;
			throw new Error("the folder is gone");
		});
		checks.start("p2", async () => {
			runs += 1;
		});
		expect(runs).toBe(2);
		await tick();
		checks.start("p1", async () => {
			runs += 1;
		});
		expect(runs).toBe(3);
	});
});
