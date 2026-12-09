/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { parseInstant } from "@nightshift/client";

import { keptSessionFrom } from "./kept-session";

const NOW = parseInstant("2026-12-09T08:00:00Z");
const stored = JSON.stringify({
	user: { id: "p1", name: "Ada", email: "ada@example.com" },
	session: { id: "s1", expiresAt: "2026-12-16T08:00:00.000Z" },
});
const kept = keptSessionFrom(stored, NOW);
const ada = { user: { id: "p1", name: "Ada", email: "ada@example.com" } };

describe("the sign-in this phone kept", () => {
	test("reads the person of a stored sign-in", () => {
		expect(kept).toEqual(ada);
	});

	test("a stored sign-in that ended is not used", () => {
		expect(keptSessionFrom(stored, parseInstant("2026-12-17T00:00:00Z"))).toBe(
			null,
		);
	});

	test("an empty or broken store has no sign-in", () => {
		expect(keptSessionFrom(null, NOW)).toBe(null);
		expect(keptSessionFrom("{}", NOW)).toBe(null);
		expect(keptSessionFrom("null", NOW)).toBe(null);
		expect(keptSessionFrom("not json", NOW)).toBe(null);
	});
});
