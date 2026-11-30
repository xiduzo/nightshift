import { now as timeNow } from "@nightshift/time";
import type { ComputerAccess } from "../../access";
import { type Actor, NIGHT_SHIFT } from "../../contract";
import type { Git } from "../../git";
import { type GitHubCli, parseGitHubRepo } from "../../github";
import type { UsageNotes } from "../../usage";
import { createCopySweep } from "./adapters/in/copy-sweep";
import { gitCloneOrigins } from "./adapters/out/git-clone-origins";
import { nodeGitHubClones } from "./adapters/out/node-git-hub-clones";
import { copyProjectHere } from "./application/copy-project-here";
import { listGitHubRepos } from "./application/list-git-hub-repos";
import { listProjectCopies } from "./application/list-project-copies";
import { readGitHubAccess } from "./application/read-git-hub-access";
import { readGitHubClone } from "./application/read-git-hub-clone";
import { startGitHubClone } from "./application/start-git-hub-clone";
import { sweepProjectCopies } from "./application/sweep-project-copies";
import type { CloneTracker } from "./domain/clones";
import {
	type CopySpace,
	createCopyState,
	type ProjectCopy,
	SWEEP_INTERVAL_MS,
} from "./domain/copies";

export type CopiesDeps = {
	computerAccess: Pick<ComputerAccess, "openComputer">;
	dataDir: string;
	tracker: CloneTracker;
	git?: Git;
	gh?: GitHubCli;
	timeoutMs?: number;
	spaceIds: () => Promise<string[]>;
	space: (spaceId: string, actor: Actor) => CopySpace;
	enabled: () => boolean;
	intervalMs?: number;
	now?: () => number;
	usage?: UsageNotes;
};

export type ProjectCopies = {
	copy(space: CopySpace, projectId: string): Promise<ProjectCopy | null>;
	list(): ProjectCopy[];
	sweep(): Promise<void>;
	start(): void;
	stop(): void;
};

export type GitHubAsks = {
	access: ReturnType<typeof readGitHubAccess>;
	repos: ReturnType<typeof listGitHubRepos>;
	start: ReturnType<typeof startGitHubClone>;
	status: ReturnType<typeof readGitHubClone>;
};

export type Copies = { gitHub: GitHubAsks; copies: ProjectCopies };

export function wireCopies(deps: CopiesDeps): Copies {
	const clones = nodeGitHubClones({
		dataDir: deps.dataDir,
		tracker: deps.tracker,
		...(deps.git ? { git: deps.git } : {}),
		...(deps.gh ? { gh: deps.gh } : {}),
		...(deps.timeoutMs !== undefined ? { timeoutMs: deps.timeoutMs } : {}),
	});
	const now = deps.now ?? timeNow;
	const ports = {
		computerAccess: deps.computerAccess,
		gitHub: clones,
		origins: gitCloneOrigins(deps.git),
		ground: {
			now,
			isGitHub: (remote: string) => parseGitHubRepo(remote) !== null,
			added: () =>
				deps.usage?.note({
					kind: "project-added",
					source: "github",
					hasRemote: true,
					starters: 0,
				}),
		},
		spaces: {
			spaceIds: deps.spaceIds,
			space: (spaceId: string) => deps.space(spaceId, NIGHT_SHIFT),
			enabled: deps.enabled,
		},
		state: createCopyState(),
	};
	const copy = copyProjectHere(ports);
	const list = listProjectCopies(ports);
	const sweep = sweepProjectCopies(ports);
	const timer = createCopySweep({
		sweep,
		intervalMs: deps.intervalMs ?? SWEEP_INTERVAL_MS,
	});
	return {
		gitHub: {
			access: readGitHubAccess(ports),
			repos: listGitHubRepos(ports),
			start: startGitHubClone(ports),
			status: readGitHubClone(ports),
		},
		copies: {
			copy: (space, projectId) => copy({ space, projectId }),
			list: () => list(),
			sweep: () => sweep(),
			start: () => timer.start(),
			stop: () => timer.stop(),
		},
	};
}
