import type { LearningFolder } from "../../application/ports";

export type InMemoryLearningFolder = LearningFolder & {
	files: Map<string, Uint8Array>;
	backups: Map<string, Map<string, string>>;
	read(projectId: string, path: string): string | undefined;
	put(projectId: string, path: string, text: string): void;
};

export function inMemoryLearningFolder(): InMemoryLearningFolder {
	const files = new Map<string, Uint8Array>();
	const key = (projectId: string, path: string) => `${projectId}:${path}`;
	const bytesOf = (data: string | Uint8Array) =>
		typeof data === "string" ? new TextEncoder().encode(data) : data;
	const backups = new Map<string, Map<string, string>>();
	const twin: InMemoryLearningFolder = {
		files,
		backups,
		read(projectId, path) {
			const bytes = files.get(key(projectId, path));
			return bytes && new TextDecoder().decode(bytes);
		},
		put(projectId, path, text) {
			files.set(key(projectId, path), bytesOf(text));
		},
		async has(projectId, path) {
			return files.has(key(projectId, path));
		},
		async bytes(projectId, path) {
			return files.get(key(projectId, path)) ?? null;
		},
		async text(projectId, path) {
			return twin.read(projectId, path) ?? null;
		},
		async append(projectId, path, data) {
			const before = files.get(key(projectId, path)) ?? new Uint8Array();
			const added = bytesOf(data);
			const next = new Uint8Array(before.length + added.length);
			next.set(before);
			next.set(added, before.length);
			files.set(key(projectId, path), next);
		},
		async write(projectId, path, text) {
			files.set(key(projectId, path), bytesOf(text));
		},
		async remove(projectId, path) {
			files.delete(key(projectId, path));
		},
		async backup(projectId, dir, name) {
			const paths = await twin.paths(projectId, dir);
			if (paths.length === 0) return null;
			const place = `backup:${projectId}:${name}`;
			if (backups.has(place)) throw new Error(`The backup ${name} exists.`);
			backups.set(
				place,
				new Map(paths.map((path) => [path, twin.read(projectId, path) ?? ""])),
			);
			return place;
		},
		async paths(projectId, dir) {
			const start = key(projectId, `${dir}/`);
			return [...files.keys()]
				.filter((each) => each.startsWith(start))
				.map((each) => each.slice(projectId.length + 1))
				.sort();
		},
	};
	return twin;
}
