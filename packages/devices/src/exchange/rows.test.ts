import { describe, expect, test } from "bun:test";
import { runRowsSchema } from "../contract/sync/rows";
import { onTheWire } from "./rows";

const session = {
	id: "session-1",
	spaceId: "space",
	runId: "run-1",
	stepId: "step-1",
	harnessSessionId: null,
	createdAt: 1,
};

describe("rows on the wire", () => {
	test("a session row carries an empty prompt, which a receiver of an older version needs", () => {
		const sent = onTheWire({
			runs: [],
			steps: [],
			sessions: [session],
			events: [],
		});
		expect(sent.sessions).toEqual([{ ...session, prompt: "" }]);
		expect(runRowsSchema.parse(sent)).toEqual(sent);
		expect(
			runRowsSchema.safeParse({ ...sent, sessions: [session] }).success,
		).toBe(false);
	});
});
