import { Refusal } from "@nightshift/refusal";

export type ProjectCopy = {
	projectId: string;
	state: "copying" | "failed";
	problem: string | null;
};

export type CopyProject = {
	id: string;
	name: string;
	repoPath: string | null;
	remote: string | null;
	folder: boolean;
};

export type CopySpace = {
	listProjects(): Promise<CopyProject[]>;
	addProject(input: { repoPath: string }): Promise<unknown>;
};

export const NOT_ON_GITHUB =
	"Night Shift can copy a project from GitHub only. Add its folder on this computer instead.";

export const NO_REMOTE =
	"This project has no remote repository. Add its folder on this computer instead.";

export const NOTHING_TO_COPY =
	"This project has no folder, so there is nothing to copy to this computer.";

export function couldNotCopy(name: string): string {
	return `Night Shift could not copy ${name}. Try again.`;
}

export function holdsAnother(path: string): string {
	return `The folder ${path} holds another repository. Move it away, then try again.`;
}

export const SWEEP_INTERVAL_MS = 60_000;

const FIRST_RETRY_MS = 5 * 60_000;
const MAX_RETRY_MS = 6 * 60 * 60_000;

export type CopyState = {
	copying: Map<string, Promise<ProjectCopy | null>>;
	failed: Map<string, { problem: string; tries: number; retryAt: number }>;
	sweeping: Promise<void> | null;
};

export function createCopyState(): CopyState {
	return { copying: new Map(), failed: new Map(), sweeping: null };
}

export function failCopy(
	state: CopyState,
	projectId: string,
	problem: string,
	now: number,
): ProjectCopy {
	const tries = (state.failed.get(projectId)?.tries ?? 0) + 1;
	const wait = Math.min(FIRST_RETRY_MS * 2 ** (tries - 1), MAX_RETRY_MS);
	state.failed.set(projectId, { problem, tries, retryAt: now + wait });
	return { projectId, state: "failed", problem };
}

export function copiesOf(state: CopyState): ProjectCopy[] {
	const out: ProjectCopy[] = [...state.copying.keys()].map((projectId) => ({
		projectId,
		state: "copying",
		problem: null,
	}));
	for (const [projectId, failure] of state.failed) {
		if (state.copying.has(projectId)) continue;
		out.push({ projectId, state: "failed", problem: failure.problem });
	}
	return out;
}

export function wantsCopy(project: CopyProject): boolean {
	return project.folder && project.repoPath === null && project.remote !== null;
}

export type CopySteps = {
	isGitHub(remote: string): boolean;
	clone(
		remote: string,
	): Promise<
		| { state: "cloning" }
		| { state: "done"; path: string }
		| { state: "failed"; problem: string }
	>;
	matchOrigin(path: string, remote: string): Promise<boolean>;
	added(): void;
	now(): number;
};

async function copyProject(
	steps: CopySteps,
	state: CopyState,
	space: CopySpace,
	project: CopyProject,
): Promise<ProjectCopy | null> {
	const fail = (problem: string) =>
		failCopy(state, project.id, problem, steps.now());
	const remote = project.remote;
	if (remote === null) return fail(NO_REMOTE);
	if (!steps.isGitHub(remote)) return fail(NOT_ON_GITHUB);
	const end = await steps.clone(remote);
	if (end.state === "failed") return fail(end.problem);
	if (end.state === "cloning") return fail(couldNotCopy(project.name));
	if (!(await steps.matchOrigin(end.path, remote))) {
		return fail(holdsAnother(end.path));
	}
	await space.addProject({ repoPath: end.path });
	steps.added();
	state.failed.delete(project.id);
	return null;
}

export function beginCopy(
	steps: CopySteps,
	state: CopyState,
	space: CopySpace,
	project: CopyProject,
): Promise<ProjectCopy | null> {
	const running = state.copying.get(project.id);
	if (running) return running;
	const copy = copyProject(steps, state, space, project)
		.catch((error) =>
			failCopy(
				state,
				project.id,
				error instanceof Refusal ? error.message : couldNotCopy(project.name),
				steps.now(),
			),
		)
		.then((end) => {
			if (end) {
				console.warn(
					`[projects] copy of ${project.name} failed: ${end.problem}`,
				);
			}
			return end;
		})
		.finally(() => state.copying.delete(project.id));
	state.copying.set(project.id, copy);
	return copy;
}
