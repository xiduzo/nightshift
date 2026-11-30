import type { ProgramHelp } from "../../application/ports";

export function inMemoryProgramHelp(helps: Record<string, string> = {}) {
	const asked: string[] = [];
	const twin = {
		async help(program: string) {
			asked.push(program);
			return helps[program] ?? null;
		},
		asked,
	};
	return twin satisfies ProgramHelp;
}
