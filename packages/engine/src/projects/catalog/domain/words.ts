import { Refusal } from "@nightshift/refusal";

export const HOSTED_NEEDS_REMOTE =
	"Your Host keeps the projects of this Space and copies them from GitHub. Put this folder on GitHub first, then add it again.";

export const WAITS_AT_GATE =
	"A run of this project waits at a Gate. Answer the Gate or stop the run first.";

export const SLEEPS =
	"A run of this project sleeps until a wait ends. Stop it first.";

export function stillRunning(what: string): string {
	return `A run of this project is still running. Stop it to ${what}.`;
}

export function alreadyHere(path: string): string {
	return `This computer already has this project, in ${path}. Choose Change folder in its menu to use this folder instead.`;
}

export function folderTaken(name: string): string {
	return `This folder is the project ${name} already. Choose another folder.`;
}

export function otherRepository(remote: string | null): string {
	return remote === null
		? "This folder has a remote repository, and this project has none. Choose the folder of this project."
		: `This folder holds another repository. Choose a copy of ${remote}.`;
}

export function folderName(path: string, name?: string): string {
	return name ?? path.split("/").at(-1) ?? path;
}

export async function noActiveRun(
	runs: {
		runIds(projectId: string): Promise<string[]>;
		isActive(runId: string): boolean;
	},
	projectId: string,
	what: string,
): Promise<string[]> {
	const runIds = await runs.runIds(projectId);
	if (runIds.some((id) => runs.isActive(id))) {
		throw new Refusal("conflict", stillRunning(what));
	}
	return runIds;
}
