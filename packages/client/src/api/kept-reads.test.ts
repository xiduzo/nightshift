import { expect, test } from "bun:test";
import { appRouter } from "@nightshift/api";
import { z } from "zod";

import { KEPT_READS, KEPT_SHAPES } from "./kept-reads";

type Procedure = { "~orpc": { outputSchema: z.ZodType } };

function replyShape(path: string): unknown {
	let node: unknown = appRouter;
	for (const part of path.split(".")) {
		node = (node as Record<string, unknown>)[part];
	}
	return z.toJSONSchema((node as Procedure)["~orpc"].outputSchema, {
		unrepresentable: "any",
		io: "output",
	});
}

test("a phone keeps its saved reads across an update only while their replies keep their shape", () => {
	const shapes = JSON.stringify(
		KEPT_READS.map((path) => [path, replyShape(path)]),
	);
	const fingerprint = new Bun.CryptoHasher("sha256")
		.update(shapes)
		.digest("hex")
		.slice(0, 16);
	expect(KEPT_SHAPES).toBe(fingerprint);
});
