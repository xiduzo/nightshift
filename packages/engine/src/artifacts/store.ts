import { randomUUID } from "node:crypto";
import {
	appendFile,
	copyFile,
	mkdir,
	readFile,
	stat,
	writeFile,
} from "node:fs/promises";
import { basename, extname, isAbsolute, join, resolve } from "node:path";
import type { AnswerFile } from "@nightshift/flows";
import { now } from "@nightshift/time";

export type Artifact = {
	id: string;
	stepId: string;
	name: string;
	title: string;
	mediaType: string;
	size: number;
	savedAt: number;
	from?: "answer";
};

export const MAX_ARTIFACT_BYTES = 512 * 1024 * 1024;

export type ArtifactStore = ReturnType<typeof createArtifactStore>;

export function artifactsRoot(dataDir: string): string {
	return join(dataDir, "artifacts");
}

export function createArtifactStore(dataDir: string) {
	const runDir = (runId: string) => join(artifactsRoot(dataDir), runId);
	const indexPath = (runId: string) => join(runDir(runId), "index.ndjson");
	const filePath = (runId: string, artifact: Pick<Artifact, "id" | "name">) =>
		join(runDir(runId), `${artifact.id}${extname(artifact.name)}`);

	async function list(runId: string): Promise<Artifact[]> {
		let text: string;
		try {
			text = await readFile(indexPath(runId), "utf8");
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
			throw error;
		}
		const artifacts: Artifact[] = [];
		for (const line of text.split("\n")) {
			if (!line) continue;
			try {
				const artifact = JSON.parse(line) as Artifact;
				if (typeof artifact.id === "string") artifacts.push(artifact);
			} catch {}
		}
		return artifacts;
	}

	return {
		list,

		async save(input: {
			runId: string;
			stepId: string;
			cwd: string;
			path: string;
			title?: string;
		}): Promise<Artifact> {
			const source = isAbsolute(input.path)
				? input.path
				: resolve(input.cwd, input.path);
			const info = await stat(source).catch(() => null);
			if (!info?.isFile()) {
				throw new Error(`No file at ${input.path}. Give the path of a file.`);
			}
			if (info.size > MAX_ARTIFACT_BYTES) {
				throw new Error(
					`${input.path} is larger than ${MAX_ARTIFACT_BYTES / 1024 / 1024} MB. Keep a smaller file.`,
				);
			}
			const name = basename(source);
			const artifact: Artifact = {
				id: randomUUID(),
				stepId: input.stepId,
				name,
				title: input.title ?? name,
				mediaType: Bun.file(source).type.split(";")[0] ?? "",
				size: info.size,
				savedAt: now(),
			};
			await mkdir(runDir(input.runId), { recursive: true });
			await copyFile(source, filePath(input.runId, artifact));
			await appendFile(indexPath(input.runId), `${JSON.stringify(artifact)}\n`);
			return artifact;
		},

		async saveAnswer(input: {
			runId: string;
			stepId: string;
			files: readonly AnswerFile[];
		}): Promise<Artifact[]> {
			if (input.files.length === 0) return [];
			await mkdir(runDir(input.runId), { recursive: true });
			const kept: Artifact[] = [];
			for (const file of input.files) {
				const bytes = Buffer.from(file.content, "base64");
				const name = basename(file.name);
				const artifact: Artifact = {
					id: randomUUID(),
					stepId: input.stepId,
					name,
					title: name,
					mediaType:
						file.mediaType.split(";")[0] ||
						(Bun.file(name).type.split(";")[0] ?? ""),
					size: bytes.byteLength,
					savedAt: now(),
					from: "answer",
				};
				await writeFile(filePath(input.runId, artifact), bytes);
				kept.push(artifact);
			}
			await appendFile(
				indexPath(input.runId),
				kept.map((artifact) => `${JSON.stringify(artifact)}\n`).join(""),
			);
			return kept;
		},

		async answerFiles(runId: string): Promise<AnswerFile[]> {
			const answers = (await list(runId)).filter(
				(artifact) => artifact.from === "answer",
			);
			const seen = new Set<string>();
			const files: AnswerFile[] = [];
			for (const artifact of answers) {
				const content = await readFile(filePath(runId, artifact)).catch(
					() => null,
				);
				if (content === null) continue;
				const name = seen.has(artifact.name)
					? `${artifact.stepId.slice(0, 8)}-${artifact.name}`
					: artifact.name;
				seen.add(name);
				files.push({
					name,
					mediaType: artifact.mediaType,
					content: content.toString("base64"),
				});
			}
			return files;
		},

		async answerFolder(
			runId: string,
			files: readonly AnswerFile[],
		): Promise<{ dir: string; paths: string[] }> {
			const dir = join(runDir(runId), "answers");
			await mkdir(dir, { recursive: true });
			const paths: string[] = [];
			for (const file of files) {
				const path = join(dir, basename(file.name));
				await writeFile(path, Buffer.from(file.content, "base64"));
				paths.push(path);
			}
			return { dir, paths };
		},

		async file(
			runId: string,
			artifactId: string,
		): Promise<{ artifact: Artifact; path: string } | null> {
			const artifact = (await list(runId)).find((one) => one.id === artifactId);
			return artifact ? { artifact, path: filePath(runId, artifact) } : null;
		},
	};
}
