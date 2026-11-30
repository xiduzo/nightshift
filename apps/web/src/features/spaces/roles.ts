import type { SpaceRole } from "@/shared/api";

const ROLES: Record<SpaceRole, { label: string; description: string }> = {
	owner: {
		label: "Owner",
		description: "Can do everything, also delete the Space.",
	},
	admin: {
		label: "Admin",
		description: "Can do everything but delete the Space.",
	},
	member: {
		label: "Member",
		description: "Can add projects, start runs and answer gates.",
	},
	viewer: {
		label: "Viewer",
		description: "Can see projects and runs, and change nothing.",
	},
};

export const INVITE_ROLES = ["admin", "member", "viewer"] as const;

export const ALL_ROLES = ["owner", ...INVITE_ROLES] as const;

export function roleLabel(
	role: SpaceRole,
	what: "label" | "description" = "label",
): string {
	return ROLES[role][what];
}
