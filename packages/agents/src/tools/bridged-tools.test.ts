import { describe, expect, test } from "bun:test";
import { asBridgedTools, readsOnly } from "./bridged-tools";

describe("asBridgedTools", () => {
	test("a spec becomes a server tool with its name, description, fields and answer", async () => {
		const [tool] = asBridgedTools([
			{
				name: "echo",
				description: "Says the words back.",
				inputSchema: {
					type: "object",
					properties: { words: { type: "string", description: "The words." } },
					required: ["words"],
				},
				server: async (args) =>
					`You said ${(args as { words: string }).words}.`,
			},
		]);
		expect(tool?.name).toBe("echo");
		expect(tool?.description).toBe("Says the words back.");
		expect(tool?.inputSchema).toEqual({
			type: "object",
			properties: { words: { type: "string", description: "The words." } },
			required: ["words"],
		});
		expect(await tool?.execute?.({ words: "hi" })).toBe("You said hi.");
	});

	test("a spec that only reads becomes a tool that says so", () => {
		const spec = {
			name: "look",
			description: "Looks.",
			inputSchema: { type: "object" as const, properties: {}, required: [] },
			server: async () => "Seen.",
		};
		const [reads, plain] = asBridgedTools([{ ...spec, readOnly: true }, spec]);
		expect(reads && readsOnly(reads)).toBe(true);
		expect(plain && readsOnly(plain)).toBe(false);
	});
});
