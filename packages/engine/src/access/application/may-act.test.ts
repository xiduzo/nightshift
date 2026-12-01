import { describe, expect, test } from "bun:test";
import type { Permissions } from "@nightshift/auth";
import { NIGHT_SHIFT } from "../../contract";
import { inMemoryAccess } from "../adapters/out/in-memory-access";
import { mayAct } from "./may-act";

const SPACE = "space-1";
const START: Permissions = { run: ["start"] };

describe("mayAct", () => {
	test("says whether the role of a Member allows the need, and Night Shift always may", async () => {
		const ports = inMemoryAccess();
		const may = mayAct(ports);
		const viewer = ports.as("viewer", SPACE);
		const member = ports.as("member", SPACE);
		expect(await may(viewer, { spaceId: SPACE, need: START })).toBe(false);
		expect(await may(viewer, { spaceId: SPACE, need: {} })).toBe(true);
		expect(await may(member, { spaceId: SPACE, need: START })).toBe(true);
		expect(await may(NIGHT_SHIFT, { spaceId: SPACE, need: START })).toBe(true);
	});

	test("a Person who is not a Member may not", async () => {
		const ports = inMemoryAccess();
		ports.as("owner", "space-2");
		const stranger = { personId: "the-owner", door: "session" as const };
		expect(await mayAct(ports)(stranger, { spaceId: SPACE, need: {} })).toBe(
			false,
		);
	});
});
