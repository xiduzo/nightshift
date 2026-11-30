import { type FlowNode, nodeTexts } from "../../flow";

export type CliToolRef = {
	name: string;
	program: string | null;
	signsIn: boolean;
};

export type ProgramWithoutLogin = { program: string; tools: string[] };

export function commandsOf(node: FlowNode): string[] {
	return nodeTexts(node).flatMap((text) =>
		text.kind === "command" ? [text.text] : [],
	);
}

export function programsWithoutLogin(
	node: FlowNode,
	tools: readonly CliToolRef[],
): ProgramWithoutLogin[] {
	const lines = commandsOf(node).flatMap((command) =>
		command.split("\n").map(withoutComment),
	);
	if (lines.length === 0) return [];
	const byProgram = new Map<string, string[]>();
	for (const tool of tools) {
		if (!tool.signsIn) continue;
		const program = tool.program ?? tool.name;
		byProgram.set(program, [...(byProgram.get(program) ?? []), tool.name]);
	}
	const found: ProgramWithoutLogin[] = [];
	for (const [program, names] of byProgram) {
		if (names.includes(program)) continue;
		const call = callPattern(program);
		if (lines.some((line) => call.test(line))) {
			found.push({ program, tools: names.sort() });
		}
	}
	return found.sort((a, b) => a.program.localeCompare(b.program));
}

export const withoutComment = (line: string) =>
	line.replace(/(^|\s)#.*$/, "$1");

export function callPattern(program: string): RegExp {
	const name = program.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const start = String.raw`(?:^|[;&|(\x60{]|\$\(|\b(?:then|do|else|elif|if|while|until|exec|xargs|time|command|env|nohup|sudo)\s)`;
	return new RegExp(
		String.raw`${start}\s*(?:!\s+)?(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*${name}(?![\w.-])`,
	);
}
