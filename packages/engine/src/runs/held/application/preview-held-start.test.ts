import { expect, test } from "bun:test";
import { heldGround, T0 } from "../test-support";
import { previewHeldStart } from "./preview-held-start";

test("the preview names the hour a start would wait for, without holding it", async () => {
	const ground = await heldGround();
	const ada = ground.access.as("member", ground.spaceId);
	const preview = previewHeldStart(ground.ports);
	const request = { spaceId: ground.spaceId, waitMinutes: 360 };
	expect(await preview(ada, request)).toBeNull();
	ground.ports.hours.picks({ at: T0 + 3_600_000, share: 48, now: false });
	expect(await preview(ada, request)).toEqual({
		at: T0 + 3_600_000,
		share: 48,
		now: false,
	});
	expect(await preview(ada, { ...request, stopAt: T0 })).toBeNull();
	expect(await ground.ports.log.open()).toEqual([]);
});
