import { describe, expect, test } from "bun:test";
import { runs } from "./router";

const listInput = runs.list["~orpc"].inputSchema;

describe("the run list", () => {
	test("refuses a cursor that names no last activity", async () => {
		const read = await listInput?.["~standard"].validate({
			order: "activity",
			cursor: { createdAt: 1_000, id: "run-1" },
		});
		expect(read && "issues" in read && read.issues !== undefined).toBe(true);
	});

	test("takes a cursor of the current shape", async () => {
		const read = await listInput?.["~standard"].validate({
			order: "activity",
			cursor: { createdAt: 1_000, id: "run-1", lastActivityAt: 2_000 },
		});
		expect(read && "issues" in read ? read.issues : undefined).toBeUndefined();
	});
});
