import { describe, expect, test } from "bun:test";
import { OPENCODE_FACTS } from "./opencode";

describe("the OpenCode take-over command", () => {
	test("opens the session by its id in the OpenCode screen", () => {
		expect(OPENCODE_FACTS.takeOver?.("ses_1")).toBe("opencode --session ses_1");
	});
});
