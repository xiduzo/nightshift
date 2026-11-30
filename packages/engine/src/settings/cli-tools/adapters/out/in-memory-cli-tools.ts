import { inMemoryComputer } from "../../../../access/computer/adapters/out/in-memory-computer";
import { NIGHT_SHIFT } from "../../../../contract";
import { saveCliTool } from "../../application/save-cli-tool";
import type { CliToolStore } from "../../wire";
import { inMemorySavedCliTools } from "./in-memory-saved-cli-tools";

export function inMemoryCliTools() {
	const saved = inMemorySavedCliTools();
	const save = saveCliTool({
		computerAccess: inMemoryComputer(),
		saved,
		now: () => 1,
	});
	const bound = {
		list: () =>
			[...saved.read().values()].sort((a, b) => a.name.localeCompare(b.name)),
		get: (name) => saved.read().get(name) ?? null,
		save: (input) => save(NIGHT_SHIFT, input),
		remove: (name) => saved.remove(name),
	} satisfies Partial<CliToolStore>;
	return { ...bound, saved };
}
