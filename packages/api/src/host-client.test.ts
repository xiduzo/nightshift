import { describe, expect, test } from "bun:test";
import { hostRouter } from "@nightshift/devices";
import { type AnyProcedure, isProcedure } from "@orpc/server";

import { appRouter } from "./router";

describe("the peer protocol", () => {
	test("is served at the contract's paths, with its schemas and key permissions", () => {
		const groups = appRouter as unknown as Record<
			string,
			Record<string, unknown>
		>;
		let served = 0;
		for (const [group, procedures] of Object.entries(hostRouter)) {
			for (const [name, implemented] of Object.entries(procedures)) {
				const procedure = groups[group]?.[name];
				expect(isProcedure(procedure), `${group}.${name}`).toBe(true);
				const { inputSchema, outputSchema, meta } = (procedure as AnyProcedure)[
					"~orpc"
				];
				expect(inputSchema).toBe(implemented["~orpc"].inputSchema);
				expect(outputSchema).toBe(implemented["~orpc"].outputSchema);
				expect(meta).toEqual(implemented["~orpc"].meta);
				served++;
			}
		}
		expect(served).toBe(55);
	});
});
