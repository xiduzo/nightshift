import { type Git, gitOrThrow } from "./git";
import { hideSessionFiles } from "./session-files";

const adding = new Map<string, Promise<void>>();

export function addWorktree(
	git: Git,
	repoPath: string,
	args: readonly string[],
): Promise<string> {
	const added = (adding.get(repoPath) ?? Promise.resolve()).then(async () => {
		await hideSessionFiles(git, repoPath);
		return gitOrThrow(git, repoPath, ["worktree", "add", ...args]);
	});
	const settled = added.then(
		() => {},
		() => {},
	);
	adding.set(repoPath, settled);
	void settled.then(() => {
		if (adding.get(repoPath) === settled) adding.delete(repoPath);
	});
	return added;
}
