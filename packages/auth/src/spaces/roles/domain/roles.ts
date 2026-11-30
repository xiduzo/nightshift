export const statements = {
	organization: ["update", "delete"],
	member: ["create", "update", "delete", "invite", "remove", "role"],
	invitation: ["create", "cancel"],
	team: ["create", "update", "delete"],
	ac: ["create", "read", "update", "delete"],
	project: ["add", "remove", "move"],
	run: ["start", "stop", "resume", "move", "export"],
	gate: ["resolve"],
	signal: ["send"],
	offer: ["use", "make"],
	flow: ["save", "remove"],
	schedule: ["save"],
	space: ["settings", "delete"],
} as const;

export type Permissions = {
	[S in keyof typeof statements]?: (typeof statements)[S][number][];
};

const everything = {
	project: ["add", "remove", "move"],
	run: ["start", "stop", "resume", "move", "export"],
	gate: ["resolve"],
	signal: ["send"],
	offer: ["use", "make"],
	flow: ["save", "remove"],
	schedule: ["save"],
} satisfies Permissions;

export const ROLE_PERMISSIONS = {
	owner: {
		organization: ["update", "delete"],
		member: ["create", "update", "delete", "invite", "remove", "role"],
		invitation: ["create", "cancel"],
		team: ["create", "update", "delete"],
		ac: ["create", "read", "update", "delete"],
		...everything,
		space: ["settings", "delete"],
	},
	admin: {
		organization: ["update"],
		invitation: ["create", "cancel"],
		member: ["create", "update", "delete", "invite", "remove", "role"],
		team: ["create", "update", "delete"],
		ac: ["create", "read", "update", "delete"],
		...everything,
		space: ["settings"],
	},
	member: {
		organization: [],
		member: [],
		invitation: [],
		team: [],
		ac: ["read"],
		...everything,
		project: ["add"],
		offer: ["use"],
	},
	viewer: {},
} satisfies Record<string, Permissions>;

export type Role = keyof typeof ROLE_PERMISSIONS;

export function roleAllows(role: string, permissions: Permissions): boolean {
	return role.split(",").some((name) => {
		const known = name.trim();
		return (
			Object.hasOwn(ROLE_PERMISSIONS, known) &&
			grants(ROLE_PERMISSIONS[known as Role], permissions)
		);
	});
}

function grants(granted: Permissions, asked: Permissions): boolean {
	const entries = Object.entries(asked);
	if (entries.length === 0) return false;
	return entries.every(([statement, actions]) => {
		if (!Array.isArray(actions)) {
			throw new Error("Invalid access control request");
		}
		if (!Object.hasOwn(granted, statement)) return false;
		const allowed: readonly string[] =
			granted[statement as keyof Permissions] ?? [];
		return (
			actions.length > 0 &&
			actions.every(
				(action) => typeof action === "string" && allowed.includes(action),
			)
		);
	});
}
