import { mkdtempSync, rmSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { messageOf } from "@nightshift/refusal";

import type { ArtifactStore } from "../artifacts";

export const ARTIFACTS_ENV = "NS_ARTIFACTS";

export type KeptFiles = {
	path: string;
	keep: () => Promise<string[]>;
	remove: () => void;
};

export function openKeptFiles(
	store: Pick<ArtifactStore, "save">,
	step: { runId: string; stepId: string },
): KeptFiles {
	const path = mkdtempSync(join(tmpdir(), "nightshift-artifacts-"));
	return {
		path,
		async keep() {
			const entries = await readdir(path, {
				recursive: true,
				withFileTypes: true,
			}).catch(() => []);
			const files = entries
				.filter((entry) => entry.isFile())
				.map((entry) => relative(path, join(entry.parentPath, entry.name)))
				.sort();
			const problems: string[] = [];
			for (const file of files) {
				try {
					await store.save({ ...step, cwd: path, path: file, title: file });
				} catch (error) {
					problems.push(
						`Night Shift could not keep ${file}: ${messageOf(error)}`,
					);
				}
			}
			return problems;
		},
		remove() {
			rmSync(path, { recursive: true, force: true });
		},
	};
}
