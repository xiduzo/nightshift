import { describe, expect, test } from "bun:test";
import type { SettingsStore } from "@nightshift/engine/settings";
import { harnessLookup, localHarnesses } from "./harnesses";

const goose = {
	slug: "goose",
	label: "Goose",
	command: "goose-that-never-runs",
	args: ["acp"],
	// biome-ignore lint/suspicious/noTemplateCurlyInString: a secret reference, as a person writes it.
	env: { GOOSE_API_KEY: "${GOOSE_KEY}", GOOSE_MODE: "fast" },
};

describe("the harnesses of this computer", () => {
	test("a harness counts once it is added in Settings, a custom agent once it is saved", () => {
		let current = {
			harnesses: ["codex", "claude-code"],
			customAgents: [goose],
		};
		const harnesses = localHarnesses({
			settings: { current: () => current } as unknown as Pick<
				SettingsStore,
				"current"
			>,
			connections: {
				expandEnv: async () => ({ ok: true, env: {}, values: [] }),
			},
		});
		expect(harnesses.names()).toEqual(["claude-code", "codex", "acp:goose"]);
		expect(harnesses.get("codex")?.name).toBe("codex");
		expect(harnesses.get("opencode")).toBeUndefined();
		expect(harnesses.get("acp:goose")?.label).toBe("Goose");
		expect(harnesses.get("acp:other")).toBeUndefined();

		current = { harnesses: ["opencode"], customAgents: [] };
		expect(harnesses.names()).toEqual(["opencode"]);
		expect(harnesses.get("codex")).toBeUndefined();
		expect(harnesses.get("acp:goose")).toBeUndefined();
	});

	test("the assistant finds the same harnesses, and a custom agent's secrets as outside a run", async () => {
		const uses: unknown[] = [];
		const settings = {
			current: () => ({ harnesses: ["codex"], customAgents: [goose] }),
		} as unknown as Pick<SettingsStore, "current">;
		const harnesses = localHarnesses({
			settings,
			connections: {
				expandEnv: async (_env, use) => {
					uses.push(use);
					return { ok: true, env: {}, values: [] };
				},
			},
		});
		const { harnessFor } = harnessLookup(harnesses, settings, () => null);
		expect(harnessFor("codex")).toBe(harnesses.get("codex"));
		expect(harnessFor("claude-code")).toBeUndefined();
		await harnessFor("acp:goose")?.secretValues?.();
		expect(uses).toEqual([undefined]);
	});
});

describe("a custom agent", () => {
	test("hides every value its env reads, a saved secret or this computer's environment, and reads them once", async () => {
		let reads = 0;
		const harnesses = localHarnesses({
			settings: {
				current: () => ({ customAgents: [goose] }),
			} as unknown as Pick<SettingsStore, "current">,
			connections: {
				expandEnv: async () => {
					reads += 1;
					return {
						ok: true,
						env: { GOOSE_API_KEY: "from-the-environment", GOOSE_MODE: "fast" },
						values: ["from-the-environment"],
					};
				},
			},
		});
		const session = harnesses.get("acp:goose");
		expect(await session?.secretValues?.()).toEqual(["from-the-environment"]);
		expect(await session?.secretValues?.()).toEqual(["from-the-environment"]);
		expect(reads).toBe(1);
	});

	async function endOfGoose(
		notRead: { projectUnreachable?: boolean } = {},
	): Promise<unknown> {
		const settings = {
			current: () => ({
				customAgents: [
					{
						slug: "goose",
						label: "Goose",
						command: "goose-that-never-runs",
						args: ["acp"],
						// biome-ignore lint/suspicious/noTemplateCurlyInString: a secret reference, as a person writes it.
						env: { GOOSE_API_KEY: "${GOOSE_KEY}" },
					},
				],
			}),
		} as unknown as Pick<SettingsStore, "current">;
		const harnesses = localHarnesses({
			settings,
			connections: {
				expandEnv: async () => ({
					ok: false,
					missing: ["GOOSE_KEY"],
					...notRead,
				}),
			},
		});
		const goose = harnesses.get("acp:goose");
		if (!goose) throw new Error("expected the custom agent");
		let last: unknown;
		for await (const event of goose.run({
			cwd: process.cwd(),
			prompt: "Hello",
			model: "default",
			permissionMode: "acceptEdits",
			signal: new AbortController().signal,
		})) {
			last = event;
		}
		return last;
	}

	test("whose env names a secret that is not saved ends its session with what to do", async () => {
		expect(await endOfGoose()).toMatchObject({
			type: "error",
			message:
				"Goose needs the secret GOOSE_KEY, but it is not saved. Save it on the Secrets page, or remove the reference.",
		});
	});

	test("whose secret could not be read ends its session with that, and names the Host that keeps it", async () => {
		expect(await endOfGoose({ projectUnreachable: true })).toMatchObject({
			type: "error",
			message:
				"Night Shift could not read the secrets of this project now, so Goose did not get GOOSE_KEY. The Host of this Space keeps them. Check that this computer and that Host are online, then try again.",
		});
	});
});
