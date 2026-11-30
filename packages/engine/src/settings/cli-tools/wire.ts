import { cliHelp } from "@nightshift/agents/tools";
import { now as timeNow } from "@nightshift/time";
import type { ComputerAccess } from "../../access";
import { NIGHT_SHIFT } from "../../contract";
import type { DeviceDocument } from "../../documents";
import { yjsSavedCliTools } from "./adapters/out/yjs-saved-cli-tools";
import { readCliToolGuides } from "./application/read-cli-tool-guides";
import { saveCliTool } from "./application/save-cli-tool";
import { type CliTool, type CliToolInput, programOf } from "./domain/cli-tool";
import type { CliToolGuide } from "./domain/cli-tool-guides";

export type CliToolStore = {
	load(): Promise<void>;
	names(): ReadonlySet<string>;
	list(): CliTool[];
	get(name: string): CliTool | null;
	program(name: string): string;
	guides(names: readonly string[]): Promise<CliToolGuide[]>;
	save(input: CliToolInput): Promise<CliTool>;
	remove(name: string): Promise<void>;
};

export type CliTools = CliToolStore & {
	saveCliTool: ReturnType<typeof saveCliTool>;
};

export function wireCliTools(deps: {
	computerAccess: Pick<ComputerAccess, "openComputer">;
	document: DeviceDocument;
	help?: (program: string) => Promise<string | null>;
}): CliTools {
	const saved = yjsSavedCliTools(deps.document);
	const help = deps.help ?? ((program: string) => cliHelp(program));
	const save = saveCliTool({
		computerAccess: deps.computerAccess,
		saved,
		now: timeNow,
	});
	const guides = readCliToolGuides({ saved, programs: { help } });
	return {
		async load() {},
		names: () => new Set(saved.read().keys()),
		list: () =>
			[...saved.read().values()].sort((a, b) => a.name.localeCompare(b.name)),
		get: (name) => saved.read().get(name) ?? null,
		program: (name) =>
			programOf(saved.read().get(name) ?? { name, program: null }),
		guides: (names) => guides({ names }),
		save: (input) => save(NIGHT_SHIFT, input),
		remove: (name) => saved.remove(name),
		saveCliTool: save,
	};
}
