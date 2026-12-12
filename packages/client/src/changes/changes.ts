import type { AppRouterClient } from "@nightshift/api/client";

export type QueryPath = readonly string[];

export type DocumentKind =
	| "flows"
	| "flows-history"
	| "knowledge"
	| "space"
	| "device"
	| "device-copy";

type StreamChange = "runs" | "projects" | "pause" | "learnings" | "sources";

type SaveChange =
	| "secrets"
	| "members"
	| "run-memory"
	| "programs"
	| "copies"
	| "git"
	| "ollama"
	| "usage"
	| "screens"
	| "devices"
	| "logins"
	| "account"
	| "held";

export type Change = DocumentKind | StreamChange | SaveChange;

type Stale = {
	holds?: readonly QueryPath[];
	also?: readonly QueryPath[];
};

const STALE: {
	[C in Change]: C extends DocumentKind ? Stale : Omit<Stale, "holds">;
} = {
	runs: {
		also: [
			["runs", "list"],
			["runs", "held"],
			["dashboard"],
			["schedules", "list"],
			["projects", "list"],
			["knowledge", "learnings"],
			["knowledge", "review"],
			["knowledge", "trialLearnings"],
			["knowledge", "learned"],
			["flows", "kept"],
			["flows", "memory"],
		],
	},
	projects: {
		also: [["projects"], ["dashboard"], ["schedules", "list"]],
	},
	pause: { also: [["schedules", "list"]] },
	sources: { also: [["knowledge", "get"]] },
	learnings: {
		also: [
			["knowledge", "learnings"],
			["knowledge", "review"],
			["knowledge", "get"],
			["knowledge", "trialLearnings"],
			["knowledge", "learned"],
		],
	},
	flows: {
		holds: [
			["flows", "list"],
			["flows", "get"],
			["flows", "map"],
			["flows", "notices"],
			["flows", "export"],
			["schedules", "list"],
		],
		also: [
			["flows"],
			["profiles", "list"],
			["connections", "list"],
			["cliTools", "list"],
			["projects", "secrets"],
			["projects", "spaceSecrets"],
			["knowledge", "get"],
			["knowledge", "review"],
		],
	},
	"flows-history": {
		holds: [
			["flows", "revisions"],
			["flows", "revision"],
		],
	},
	knowledge: { holds: [["knowledge"]] },
	space: {
		holds: [
			["projects", "list"],
			["spaces"],
			["members"],
			["dashboard"],
			["schedules", "list"],
		],
		also: [["projects"]],
	},
	device: {
		holds: [
			["profiles"],
			["connections", "list"],
			["harnesses", "list"],
			["cliTools", "list"],
			["settings"],
			["offers"],
			["deciders"],
		],
		also: [
			["connections"],
			["harnesses"],
			["cliTools"],
			["assistant", "agents"],
		],
	},
	"device-copy": { also: [["devices"], ["offers"]] },
	secrets: {
		also: [
			["projects", "secrets"],
			["projects", "spaceSecrets"],
			["connections", "list"],
		],
	},
	members: { also: [["members"]] },
	"run-memory": {
		also: [
			["flows", "kept"],
			["flows", "memory"],
		],
	},
	programs: { also: [["programs"]] },
	copies: { also: [["projects", "copies"]] },
	git: { also: [["projects", "check"]] },
	ollama: { also: [["ollama"]] },
	usage: { also: [["usage"]] },
	screens: { also: [["notifications"]] },
	devices: { also: [["devices"]] },
	logins: {
		also: [
			["cliTools", "list"],
			["connections", "list"],
		],
	},
	account: { also: [["account"]] },
	held: { also: [["runs", "held"]] },
};

type PathsOf<T, Prefix extends string = ""> = {
	[K in keyof T & string]: T[K] extends (...args: never[]) => unknown
		? `${Prefix}${K}`
		: PathsOf<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

type RoutePath = PathsOf<AppRouterClient>;

export const SAVES: {
	readonly [Route in RoutePath]?: readonly Change[];
} = {
	"spaces.switch": [],
	"spaces.create": [],
	"invitations.accept": [],
	"spaces.setUsage": ["space"],
	"members.invite": ["members"],
	"members.cancelInvitation": ["members"],
	"members.setRole": ["members"],
	"members.remove": ["members"],

	"projects.add": ["space"],
	"projects.addWithoutFolder": ["space"],
	"projects.useFolder": ["space"],
	"projects.rename": ["space"],
	"projects.remove": ["space"],
	"projects.move": ["space"],
	"projects.copyHere": ["copies"],
	"projects.cloneFromGitHub": [],
	"projects.setUpGit": ["git"],
	"projects.installGit": [],
	"projects.setSecret": ["secrets"],
	"projects.removeSecret": ["secrets"],
	"projects.moveSecretOut": ["secrets"],
	"projects.moveSecretIn": ["secrets"],
	"projects.moveSecretFromDevice": ["secrets"],
	"projects.setSpaceSecret": ["secrets"],
	"projects.removeSpaceSecret": ["secrets"],
	"projects.moveSecretToSpace": ["secrets"],
	"projects.moveSecretFromSpace": ["secrets"],

	"flows.save": ["flows", "flows-history"],
	"flows.restore": ["flows", "flows-history"],
	"flows.import": ["flows", "flows-history"],
	"flows.copy": ["flows", "flows-history"],
	"flows.remove": ["flows"],
	"flows.dismissNotice": ["flows"],
	"flows.resetKept": ["run-memory"],
	"flows.forgetMemory": ["run-memory"],
	"schedules.save": ["flows"],
	"schedules.pauseTonight": ["pause"],
	"schedules.resumeTonight": ["pause"],

	"knowledge.saveSource": ["flows"],
	"knowledge.removeSource": ["flows", "knowledge"],
	"knowledge.syncSource": ["runs", "sources"],
	"knowledge.markNotTopic": ["knowledge"],
	"knowledge.markQuestion": ["knowledge"],
	"knowledge.setMeaning": ["knowledge"],
	"knowledge.setLearningMode": ["knowledge"],
	"knowledge.setReader": ["knowledge"],
	"knowledge.keepLearning": [],
	"knowledge.deleteLearning": [],
	"knowledge.settleNote": [],
	"knowledge.tell": [],
	"knowledge.retireNote": ["knowledge"],
	"knowledge.restoreNote": ["knowledge"],
	"knowledge.keepNote": ["knowledge"],
	"knowledge.moveNote": ["knowledge"],

	"gates.resolve": [],
	"schedules.runNow": [],
	"runs.start": [],
	"runs.startAgain": [],
	"runs.hold": ["held"],
	"runs.startHeldNow": ["held"],
	"runs.cancelHeld": ["held"],
	"runs.stop": [],
	"runs.resume": [],
	"runs.restartStep": [],
	"runs.rerun": [],
	"runs.move": [],
	"runs.signal": [],
	"runs.releaseLease": [],
	"runs.useful": [],
	"runs.takeOver": [],

	"notifications.settings.save": [],
	"notifications.targets.register": ["screens"],
	"notifications.targets.remove": ["screens"],

	"settings.save": ["device", "devices"],
	"usage.resetId": ["usage"],
	"profiles.save": ["device"],
	"profiles.remove": ["device"],
	"connections.save": ["device"],
	"connections.remove": ["device"],
	"connections.setSecret": ["device"],
	"connections.removeSecret": ["device"],
	"connections.moveSecret": ["device"],
	"cliTools.save": ["device"],
	"cliTools.remove": ["device"],
	"cliTools.signIn": ["logins"],
	"harnesses.add": ["device"],
	"harnesses.remove": ["device"],
	"harnesses.saveCustom": ["device"],
	"programs.setUp": ["device", "programs"],
	"offers.make": ["device"],
	"offers.withdraw": ["device"],
	"ollama.pull": ["ollama"],
	"agentSetup.install": [],
	"agentSetup.signIn": [],
	"agentSetup.sendCode": [],
	"agentSetup.cancel": [],
	"deciderSetup.installOllama": [],
	"deciderSetup.useLocal": [],
	"deciderSetup.useTypesafe": [],
	"deciderSetup.cancel": [],
	"account.setLogin": ["account"],

	"devices.moveSecret": ["secrets"],
	"devices.review": [],
	"devices.approve": ["devices"],
	"devices.deny": ["devices"],
	"devices.revoke": ["devices"],
	"devices.forget": ["devices"],
	"devices.removePhone": ["devices"],
	"devices.merge.run": [],
	"devices.leave": [],
};

export function savedBy(path: readonly string[]): readonly Change[] {
	return SAVES[path.join(".") as RoutePath] ?? [];
}

const CHANGES = Object.keys(STALE) as Change[];

const DOCUMENT_KINDS: ReadonlySet<string> = new Set<DocumentKind>([
	"flows",
	"flows-history",
	"knowledge",
	"space",
	"device",
	"device-copy",
]);

function holdsOf(change: Change): readonly QueryPath[] {
	const stale: Stale = STALE[change];
	return stale.holds ?? [];
}

function within(inner: QueryPath, outer: QueryPath): boolean {
	return (
		outer.length <= inner.length &&
		outer.every((part, index) => inner[index] === part)
	);
}

function covering(paths: readonly QueryPath[]): QueryPath[] {
	const kept: QueryPath[] = [];
	paths.forEach((path, index) => {
		const covered = paths.some(
			(other, at) =>
				within(path, other) && (other.length < path.length || at < index),
		);
		if (!covered) kept.push(path);
	});
	return kept;
}

export function staleAfter(changes: Iterable<Change>): QueryPath[] {
	const wanted = new Set(changes);
	return covering(
		CHANGES.filter((change) => wanted.has(change)).flatMap((change) => [
			...holdsOf(change),
			...(STALE[change].also ?? []),
		]),
	);
}

export function heldByDocuments(): QueryPath[] {
	return covering(CHANGES.flatMap(holdsOf));
}

export function documentOf(name: string): DocumentKind | null {
	const prefix = name.split(":")[0] ?? "";
	return DOCUMENT_KINDS.has(prefix) ? (prefix as DocumentKind) : null;
}
