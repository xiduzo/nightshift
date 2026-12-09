import type { AgentSessionInput, SessionContribution } from "./types";

const joined = (texts: readonly (string | undefined)[]) =>
	texts.filter((text) => text !== undefined).join("\n\n");

export function foldContributions(
	session: Pick<AgentSessionInput, "prompt" | "stepReport">,
	contributions: readonly SessionContribution[],
): Pick<
	AgentSessionInput,
	| "prompt"
	| "stepReport"
	| "env"
	| "addDirs"
	| "instructions"
	| "tools"
	| "toolsInstruction"
> {
	const env: Record<string, string> = Object.assign(
		{},
		...contributions.map((added) => added.env),
	);
	const report: NonNullable<SessionContribution["report"]> = Object.assign(
		{},
		...contributions.map((added) => added.report),
	);
	const addDirs = contributions.flatMap((added) => added.addDirs ?? []);
	const tools = contributions.flatMap((added) => added.tools ?? []);
	const instructions = joined(contributions.map((added) => added.instructions));
	const toolsInstruction = contributions.some((added) => added.toolsInstruction)
		? joined(
				contributions.map(
					(added) => added.toolsInstruction ?? added.instructions,
				),
			)
		: "";
	const { prompt, stepReport } = session;
	return {
		prompt: joined([
			prompt,
			...contributions.map((added) => added.afterPrompt),
		]),
		...(Object.keys(env).length > 0 ? { env } : {}),
		...(addDirs.length > 0 ? { addDirs } : {}),
		...(instructions ? { instructions } : {}),
		...(tools.length > 0 ? { tools } : {}),
		...(toolsInstruction ? { toolsInstruction } : {}),
		...(stepReport
			? {
					stepReport:
						Object.keys(report).length > 0
							? { ...(stepReport === true ? {} : stepReport), ...report }
							: stepReport,
				}
			: {}),
	};
}
