import type { Login } from "@nightshift/flows";
import type { NotRead } from "../contract";

const PERSONAL_ON_HOST =
	"Personal secrets do not work on the Host. Move it to the Space or the project.";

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

export function missingSecrets(
	subject: string,
	missing: readonly string[],
	found: NotRead,
	orElse: (it: string) => string,
): string {
	const names = missing.join(", ");
	const onHost = found.personalHere ? ` ${PERSONAL_ON_HOST}` : "";
	if (found.projectUnreachable || found.unreachable) {
		const notRead = [
			found.projectUnreachable ? "the secrets of this project" : "",
			found.unreachable ? "your Personal secrets" : "",
		]
			.filter(Boolean)
			.join(" and ");
		const computers = found.projectUnreachable
			? "this computer and the computer that keeps this Space are"
			: "this computer is";
		const who = `${subject.charAt(0).toLowerCase()}${subject.slice(1)}`;
		return `Night Shift could not read ${notRead} now, so ${who} did not get ${names}. Check that ${computers} online, then try again.${onHost}`;
	}
	const [noun, isNot, it] =
		missing.length === 1
			? ["secret", "it is", "it"]
			: ["secrets", "they are", "them"];
	return `${subject} needs the ${noun} ${names}, but ${isNot} not saved. Save ${it} on the Secrets page, or ${orElse(it)}.${onHost}`;
}
