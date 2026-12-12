import type { Login } from "@nightshift/flows";
export type DeviceCliTool = {
	name: string;
	program: string | null;
	description: string | null;
	login: Login | null;
	git: { host: string; helper: string } | null;
	updatedAt: number;
};

export type DeviceCliToolGuide = {
	name: string;
	program?: string;
	login?: boolean;
	description: string | null;
	help: string | null;
};

export const programOf = (
	tool: Pick<DeviceCliTool, "name" | "program">,
): string => tool.program ?? tool.name;

export function cliToolsInstruction(
	tools: readonly DeviceCliToolGuide[],
): string {
	if (tools.length === 0) return "";
	const sections = tools.map((tool) => {
		const lines = [`### ${tool.name}`];
		if (tool.description) lines.push("", tool.description);
		if (tool.program && tool.program !== tool.name) {
			lines.push(
				"",
				`\`${tool.name}\` runs \`${tool.program}\`${tool.login ? " with its own login" : ""}. Type \`${tool.name}\` where you would type \`${tool.program}\`.`,
			);
		}
		if (tool.help) {
			const longest = Math.max(
				0,
				...(tool.help.match(/`+/g) ?? []).map((run) => run.length),
			);
			const fence = "`".repeat(Math.max(3, longest + 1));
			lines.push(
				"",
				`\`${tool.name} --help\`:`,
				"",
				`${fence}text`,
				tool.help,
				fence,
			);
		}
		return lines.join("\n");
	});
	return [
		"## CLI tools",
		"",
		"You can run these programs in your shell. Use them instead of guessing at an API. For the details of one command, run it with `--help`.",
		"",
		sections.join("\n\n"),
	].join("\n");
}
