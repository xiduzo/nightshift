import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gitBehindStub } from "./git";

const developerDir = process.env.DEVELOPER_DIR;
let tools: string;
beforeEach(async () => {
	delete process.env.DEVELOPER_DIR;
	tools = await mkdtemp(join(tmpdir(), "nightshift-git-stub-"));
});
afterEach(async () => {
	if (developerDir === undefined) delete process.env.DEVELOPER_DIR;
	else process.env.DEVELOPER_DIR = developerDir;
	await rm(tools, { recursive: true, force: true });
});

async function installTools() {
	await mkdir(join(tools, "usr", "bin"), { recursive: true });
	await writeFile(join(tools, "usr", "bin", "git"), "");
}

test("the stub of Apple gives way to the git of the chosen tools", async () => {
	await installTools();
	expect(gitBehindStub("/usr/bin/git", tools)).toBe(
		join(tools, "usr", "bin", "git"),
	);
});

test("the stub runs when the chosen tools have no git", () => {
	expect(gitBehindStub("/usr/bin/git", tools)).toBe("/usr/bin/git");
});

test("a git that is not the stub runs as it is", async () => {
	await installTools();
	expect(gitBehindStub("/opt/homebrew/bin/git", tools)).toBe(
		"/opt/homebrew/bin/git",
	);
});

test("the stub picks the tools when DEVELOPER_DIR names them", async () => {
	await installTools();
	process.env.DEVELOPER_DIR = "/elsewhere";
	expect(gitBehindStub("/usr/bin/git", tools)).toBe("/usr/bin/git");
});
