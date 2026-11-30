import { Refusal } from "@nightshift/refusal";

export const NOT_A_PROJECT_HERE =
	"This computer does not keep that project. Check that the project is in this Space.";

export const NOT_YOUR_STEP =
	"This device has no step of that run now. Only the device a step runs on gets the project's secrets.";

export const NOT_IN_SPACE =
	"This device takes no part in that Space. Ask an owner of the Space to invite you.";

export const NOT_A_SPACE_HERE =
	"This computer does not keep that Space. Check that you work in the right Space.";

export const OWNER_ONLY =
	"Only the owner of this computer can change this project's secrets here.";

export type ProjectAt = { spaceId: string; projectId: string };

export type StepAt = ProjectAt & { runId: string };

export type HostOf = (spaceId: string) => Promise<string | null>;

export type RoleRule<R> = {
	savesFlows(role: R): boolean;
	refusalWords(): string;
};

export type SecretsWho<R> = {
	roleIn(spaceId: string): Promise<R | null>;
	saves: boolean;
};

export function memberWhoSaves<R>(
	role: R | null,
	saves: boolean,
	rule: RoleRule<R>,
): void {
	if (!role) throw new Refusal("forbidden", NOT_IN_SPACE);
	if (saves && !rule.savesFlows(role)) {
		throw new Refusal("forbidden", rule.refusalWords());
	}
}

export async function keptHere(
	spaceOf: (projectId: string) => Promise<string | null>,
	hostOf: HostOf,
	at: ProjectAt,
): Promise<void> {
	const kept = await spaceOf(at.projectId);
	if (
		kept === null ||
		kept !== at.spaceId ||
		(await hostOf(at.spaceId)) !== null
	) {
		throw new Refusal("not-found", NOT_A_PROJECT_HERE);
	}
}

export async function projectAccess<R>(
	spaceOf: (projectId: string) => Promise<string | null>,
	hostOf: HostOf,
	at: ProjectAt,
	who: SecretsWho<R>,
	rule: RoleRule<R>,
): Promise<void> {
	await keptHere(spaceOf, hostOf, at);
	memberWhoSaves(await who.roleIn(at.spaceId), who.saves, rule);
}

export async function spaceAccess<R>(
	hostOf: HostOf,
	spaceId: string,
	who: SecretsWho<R>,
	rule: RoleRule<R>,
): Promise<void> {
	if ((await hostOf(spaceId)) !== null) {
		throw new Refusal("not-found", NOT_A_SPACE_HERE);
	}
	memberWhoSaves(await who.roleIn(spaceId), who.saves, rule);
}

export async function keptStepValues(
	values: {
		project(
			projectId: string,
			names?: readonly string[],
		): Promise<Record<string, string>>;
		space(
			spaceId: string,
			names?: readonly string[],
		): Promise<Record<string, string>>;
	},
	step: StepAt,
	names?: readonly string[],
): Promise<Record<string, string>> {
	return {
		...(await values.project(step.projectId, names)),
		...(await values.space(step.spaceId, names)),
	};
}

export type NamedSecret = {
	name: string;
	setAt: number;
	setBy: { id: string; name: string } | null;
};

export function settersOf(kept: readonly { setBy: string | null }[]): string[] {
	return [...new Set(kept.flatMap((k) => (k.setBy ? [k.setBy] : [])))];
}

export function namedSecrets(
	kept: readonly { name: string; setAt: number; setBy: string | null }[],
	names: ReadonlyMap<string, string>,
): NamedSecret[] {
	return kept.map((k) => ({
		name: k.name,
		setAt: k.setAt,
		setBy:
			k.setBy === null
				? null
				: { id: k.setBy, name: names.get(k.setBy) ?? "Someone" },
	}));
}

export async function atKeeper<T>(
	keeper: string | null,
	person: { personId: string; ownerId: string },
	here: () => Promise<T>,
	atHost: (hostId: string) => Promise<T>,
): Promise<T> {
	if (keeper === null) return here();
	if (person.personId !== person.ownerId) {
		throw new Refusal("forbidden", OWNER_ONLY);
	}
	return atHost(keeper);
}
