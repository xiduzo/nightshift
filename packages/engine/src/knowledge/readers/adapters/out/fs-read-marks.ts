import type { Dirent } from "node:fs";
import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { writeWhole } from "../../../../archive";
import type { ReadMarks } from "../../application/ports";
import type { KeptRead } from "../../domain/page-read";

const MAX_PAGES = 5_000;

const MAX_LINKS = 1_000;

const WRITE_AFTER_MS = 2_000;

const markSchema = z.object({
	etag: z.string().optional(),
	lastModified: z.string().optional(),
	fingerprint: z.string(),
});

const entrySchema = z.object({
	mark: markSchema,
	links: z.array(z.string()),
});

const fileSchema = z.record(z.string(), entrySchema);

const OLD_PART = ".json.part";

async function removeOldParts(root: string): Promise<void> {
	let entries: Dirent[];
	try {
		entries = await readdir(root, { withFileTypes: true });
	} catch {
		return;
	}
	const parts = entries.filter(
		(entry) => entry.isFile() && entry.name.endsWith(OLD_PART),
	);
	let removed = 0;
	for (const part of parts) {
		try {
			await rm(join(root, part.name));
			removed++;
		} catch (error) {
			console.warn(
				`An old part file of the page read marks stays: ${part.name}`,
				error,
			);
		}
	}
	if (removed > 0) {
		console.info(
			`Removed ${removed} old part file${removed === 1 ? "" : "s"} (*${OLD_PART}) of the page read marks from ${root}.`,
		);
	}
}

export function fsReadMarks(dataDir: string): ReadMarks {
	const root = join(dataDir, "knowledge", ".reads");
	const loaded = new Map<string, Map<string, KeptRead>>();
	const dirty = new Set<string>();
	let timer: ReturnType<typeof setTimeout> | null = null;
	let swept: Promise<void> | null = null;

	const keyOf = (reader: string, url: string) => `${reader} ${url}`;
	const fileOf = (projectId: string) =>
		join(root, `${projectId.replace(/[^\w-]/g, "_")}.json`);

	async function load(projectId: string): Promise<Map<string, KeptRead>> {
		const kept = loaded.get(projectId);
		if (kept) return kept;
		swept ??= removeOldParts(root);
		await swept;
		let entries = new Map<string, KeptRead>();
		try {
			const parsed = fileSchema.safeParse(
				JSON.parse(await readFile(fileOf(projectId), "utf8")),
			);
			if (parsed.success) entries = new Map(Object.entries(parsed.data));
		} catch {}
		loaded.set(projectId, entries);
		return entries;
	}

	async function write(projectId: string): Promise<void> {
		const entries = loaded.get(projectId);
		if (!entries) return;
		await writeWhole(
			fileOf(projectId),
			JSON.stringify(Object.fromEntries(entries)),
		);
	}

	async function flush(): Promise<void> {
		if (timer) clearTimeout(timer);
		timer = null;
		const projects = [...dirty];
		dirty.clear();
		for (const projectId of projects) {
			await write(projectId).catch((error) => {
				console.warn("The marks of the page reads were not saved:", error);
			});
		}
	}

	return {
		async get(projectId, reader, url) {
			return (await load(projectId)).get(keyOf(reader, url)) ?? null;
		},
		async set(projectId, reader, url, kept) {
			const entries = await load(projectId);
			const key = keyOf(reader, url);
			entries.delete(key);
			entries.set(key, {
				mark: { ...kept.mark },
				links: kept.links.slice(0, MAX_LINKS),
			});
			for (const old of entries.keys()) {
				if (entries.size <= MAX_PAGES) break;
				entries.delete(old);
			}
			dirty.add(projectId);
			if (!timer) {
				timer = setTimeout(() => {
					flush().catch(() => {});
				}, WRITE_AFTER_MS);
				timer.unref?.();
			}
		},
		flush,
	};
}
