import {
	type CliToolGuide,
	guideOf,
	helpProgramOf,
} from "../domain/cli-tool-guides";
import type { ProgramHelp, SavedCliTools } from "./ports";

export type ReadCliToolGuidesPorts = {
	saved: Pick<SavedCliTools, "read">;
	programs: ProgramHelp;
};

export const readCliToolGuides =
	(ports: ReadCliToolGuidesPorts) =>
	(request: { names: readonly string[] }): Promise<CliToolGuide[]> =>
		Promise.all(
			request.names.map(async (name) => {
				const tool = ports.saved.read().get(name);
				return guideOf(
					name,
					tool,
					await ports.programs.help(helpProgramOf(name, tool)),
				);
			}),
		);
