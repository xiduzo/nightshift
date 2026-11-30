import type { Machine } from "@/features/devices";

export function hasProject(
	machine: Machine | null,
	projectId: string,
	withFolder: boolean,
): boolean {
	if (!withFolder) return true;
	return machine?.projectIds?.includes(projectId) ?? true;
}
