import {
	type AgentProfile,
	type CustomAgent,
	customAgentSlug,
	HARNESS_CATALOG,
	type HarnessName,
	isAgentProfile,
	isCustomHarness,
	modelAddressProblem,
	type Profile,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";

export type ProfileView = Profile & { id: string; updatedAt: number };

export type ProfileBook = {
	get(id: string): ProfileView | null;
	byName(name: string): ProfileView | null;
	list(): ProfileView[];
	save(input: Profile, id?: string): Promise<ProfileView>;
};

export type NamedTools = { get(name: string): unknown };

export type HarnessBook = {
	current(): {
		harnesses: HarnessName[];
		agentPermissionMode: AgentProfile["permissionMode"];
	};
	save(patch: { harnesses: HarnessName[] }): Promise<unknown>;
};

export const PROFILE_REMOVED = "This profile was removed. Add it again.";
export const CUSTOM_AGENT_REMOVED =
	"This custom agent was removed. Add it again.";

export function profileNameTaken(name: string): string {
	return `A profile named "${name}" already exists. Pick another name.`;
}

export function connectionTaken(name: string): string {
	return `A connection named "${name}" already exists. Pick another name.`;
}

export function noConnectionsNamed(names: readonly string[]): string {
	return `There is no connection named ${names.map((n) => `"${n}"`).join(", ")}. Add it under Agents → Tools first.`;
}

export function noCliToolsNamed(names: readonly string[]): string {
	return `There is no CLI tool named ${names.map((n) => `"${n}"`).join(", ")}. Add it under Agents → Tools first.`;
}

export function customAgentTaken(slug: string): string {
	return `A custom agent named acp:${slug} already exists. Pick another name.`;
}

export function harnessInUse(using: readonly string[], label: string): string {
	return `The ${using.length === 1 ? "profile" : "profiles"} ${using.join(", ")} run on ${label}. Move ${using.length === 1 ? "it" : "them"} to another harness first.`;
}

export function customAgentOf(
	agents: readonly CustomAgent[],
	name: string,
): CustomAgent | undefined {
	return isCustomHarness(name)
		? agents.find((a) => a.slug === customAgentSlug(name))
		: undefined;
}

export async function saveProfile(
	stores: {
		connections: NamedTools;
		cliTools: NamedTools;
		profiles: ProfileBook;
	},
	profile: Profile,
	options: {
		id?: string;
	} = {},
): Promise<ProfileView> {
	const { id } = options;
	const current = id === undefined ? null : stores.profiles.get(id);
	if (id !== undefined && !current) {
		throw new Refusal("not-found", PROFILE_REMOVED);
	}
	const taken = stores.profiles.byName(profile.name);
	if (taken && taken.id !== id) {
		throw new Refusal("conflict", profileNameTaken(profile.name));
	}
	const unknown = (isAgentProfile(profile) ? profile.connections : []).filter(
		(name) => !stores.connections.get(name),
	);
	if (unknown.length > 0) {
		throw new Refusal("conflict", noConnectionsNamed(unknown));
	}
	const unknownClis = (isAgentProfile(profile) ? profile.clis : []).filter(
		(name) => !stores.cliTools.get(name),
	);
	if (unknownClis.length > 0) {
		throw new Refusal("conflict", noCliToolsNamed(unknownClis));
	}
	const misfit = isAgentProfile(profile) ? null : modelAddressProblem(profile);
	if (misfit !== null) throw new Refusal("invalid", misfit);
	return stores.profiles.save(profile, id);
}

export async function rewriteProfiles(
	profiles: Pick<ProfileBook, "list" | "save">,
	pick: (profile: AgentProfile) => Partial<AgentProfile> | null,
): Promise<void> {
	for (const p of profiles.list()) {
		if (!isAgentProfile(p)) continue;
		const change = pick(p);
		if (!change) continue;
		const { id, updatedAt: _at, ...profile } = p;
		await profiles.save({ ...profile, ...change }, id);
	}
}

export async function addHarness(
	stores: { settings: HarnessBook },
	harness: HarnessName,
): Promise<void> {
	const added = stores.settings.current().harnesses;
	if (added.includes(harness)) return;
	await stores.settings.save({ harnesses: [...added, harness] });
}

export async function agentProfileOn(
	stores: {
		settings: HarnessBook;
		profiles: ProfileBook;
		connections: NamedTools;
		cliTools: NamedTools;
	},
	harness: HarnessName,
	program: string,
): Promise<{ id: string; name: string }> {
	await addHarness(stores, harness);
	const existing = stores.profiles
		.list()
		.find((p) => isAgentProfile(p) && p.harness === harness);
	if (existing) return { id: existing.id, name: existing.name };
	const profile = await saveProfile(stores, {
		name: freeProfileName(stores.profiles, program),
		harness,
		model: HARNESS_CATALOG[harness].defaultModel,
		permissionMode: stores.settings.current().agentPermissionMode,
		clis: [],
		connections: [],
	});
	return { id: profile.id, name: profile.name };
}

export function everyNameTaken(base: string): string {
	return `Every profile name for ${base} is taken. Add the profile yourself.`;
}

export function freeProfileName(
	profiles: Pick<ProfileBook, "byName">,
	program: string,
): string {
	const file = program.split(/[\\/]/).at(-1) ?? program;
	const base =
		file
			.toLowerCase()
			.replace(/[^a-z0-9_]/g, "_")
			.replace(/^[^a-z]+/, "")
			.slice(0, 36) || "agent";
	if (!profiles.byName(base)) return base;
	for (let n = 2; n < 100; n++) {
		const name = `${base}_${n}`;
		if (!profiles.byName(name)) return name;
	}
	throw new Refusal("conflict", everyNameTaken(base));
}
