import { effortSchema } from "@nightshift/flows";
import type { Effort, PermissionMode } from "@/shared/api";

export const PERMISSION_MODES: { value: PermissionMode; label: string }[] = [
	{
		value: "auto",
		label: "Auto (approves safe actions, for runs without you)",
	},
	{ value: "acceptEdits", label: "Accept edits (no shell commands)" },
	{ value: "default", label: "Ask for each tool" },
	{ value: "plan", label: "Plan only" },
	{ value: "bypassPermissions", label: "Bypass permissions" },
];

export const EFFORTS: readonly Effort[] = effortSchema.options;

export function permissionLabel(mode: PermissionMode): string {
	return PERMISSION_MODES.find((m) => m.value === mode)?.label ?? mode;
}
