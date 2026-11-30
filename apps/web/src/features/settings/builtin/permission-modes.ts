import type { PermissionMode } from "@/shared/api";

export const PERMISSION_MODES: {
	value: PermissionMode;
	label: string;
	description: string;
}[] = [
	{
		value: "auto",
		label: "Auto",
		description:
			"Claude Code approves safe actions itself. Made for runs without you.",
	},
	{
		value: "acceptEdits",
		label: "Accept edits",
		description: "Edits files. Runs no commands without your approval.",
	},
	{
		value: "default",
		label: "Ask for each tool",
		description: "Asks before each tool. Without you there, the agent stops.",
	},
	{
		value: "plan",
		label: "Plan only",
		description: "Reads the project and writes a plan. Changes nothing.",
	},
	{
		value: "bypassPermissions",
		label: "Bypass permissions",
		description:
			"Runs every tool and shell command without asking. Use it only on a project you trust.",
	},
];
