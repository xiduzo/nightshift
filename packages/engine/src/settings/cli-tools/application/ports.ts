import type { CliTool, CliToolEntry } from "../domain/cli-tool";

export type SavedCliTools = {
	read(): ReadonlyMap<string, CliTool>;
	write(name: string, entry: CliToolEntry): Promise<void>;
	remove(name: string): Promise<void>;
};

/** @filledBy agents */
export type ProgramHelp = {
	help(program: string): Promise<string | null>;
};
