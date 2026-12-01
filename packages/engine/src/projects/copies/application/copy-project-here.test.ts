import { describe, expect, test } from "bun:test";
import { PROJECT_NOT_FOUND } from "../../keep";
import { inMemoryGitHubClones } from "../adapters/out/in-memory-git-hub-clones";
import {
	inMemoryCopiesPorts,
	inMemoryCopySpace,
} from "../adapters/out/in-memory-neighbours";
import { NOTHING_TO_COPY } from "../domain/copies";
import { copyProjectHere } from "./copy-project-here";
import { listProjectCopies } from "./list-project-copies";

function seeded() {
	const ports = inMemoryCopiesPorts();
	ports.origins.set("/data/projects/acme/app", "github.com/acme/app");
	const space = inMemoryCopySpace(
		[
			{
				id: "app",
				name: "app",
				repoPath: null,
				remote: "github.com/acme/app",
				folder: true,
			},
			{
				id: "lab",
				name: "lab",
				repoPath: null,
				remote: "gitlab.com/acme/lab",
				folder: true,
			},
			{
				id: "feeds",
				name: "feeds",
				repoPath: null,
				remote: null,
				folder: false,
			},
		],
		(path) => ports.origins.origins.get(path),
	);
	ports.spaces.spaces["space-1"] = space;
	return { ports, space };
}

describe("copyProjectHere", () => {
	test("copies the project from GitHub and adds the clone as its Clone here", async () => {
		const { ports, space } = seeded();
		await copyProjectHere(ports)({ space, projectId: "app" });
		await ports.state.copying.get("app");
		expect(space.added).toEqual(["/data/projects/acme/app"]);
		expect(ports.ground.notes).toBe(1);
		await copyProjectHere(ports)({ space, projectId: "app" });
		expect(ports.state.copying.size).toBe(0);
		expect(space.added).toHaveLength(1);
	});

	test("refuses a project the Space lacks and one without a folder", async () => {
		const { ports, space } = seeded();
		await expect(
			copyProjectHere(ports)({ space, projectId: "none" }),
		).rejects.toThrow(PROJECT_NOT_FOUND);
		await expect(
			copyProjectHere(ports)({ space, projectId: "feeds" }),
		).rejects.toThrow(NOTHING_TO_COPY);
	});

	test("starts the copy and answers before it ends, and the copy keeps its failure", async () => {
		const { ports, space } = seeded();
		const gitHub = inMemoryGitHubClones();
		const slow = { ...ports, gitHub };
		const list = listProjectCopies(slow);
		await copyProjectHere(slow)({ space, projectId: "app" });
		expect(list()).toEqual([
			{ projectId: "app", state: "copying", problem: null },
		]);
		gitHub.fail("github.com/acme/app", "GitHub did not answer.");
		await slow.state.copying.get("app");
		expect(list()).toEqual([
			{ projectId: "app", state: "failed", problem: "GitHub did not answer." },
		]);
	});
});
