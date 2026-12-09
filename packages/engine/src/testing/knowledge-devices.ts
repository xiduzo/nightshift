import { mkdir, readFile, stat, utimes, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { project } from "@nightshift/db/schema";
import * as Y from "yjs";
import { type ArchiveHost, createSpaceArchive } from "../archive";
import { createSyncedDocuments, documentName } from "../documents";
import { wireFiles } from "../knowledge/files";
import { fsKnowledgeFolders } from "../knowledge/files/adapters/out/fs-knowledge-folders";
import { wireLearnings } from "../knowledge/learnings";
import { isMarkdown, markdownHeadings } from "../knowledge/search";
import { createKnowledgeFolderLocks, wireSync } from "../knowledge/sync";
import { createSandbox, type Sandbox } from "./test-support";

export function memoryHost() {
	const kept = new Map<string, Uint8Array>();
	const state = { down: false };
	const host: ArchiveHost = {
		async archivePut({ ref, content }) {
			if (state.down) throw new TypeError("The network connection was lost.");
			if (ref.kind !== "content" || typeof content === "string") return false;
			kept.set(ref.sha256, content.slice());
			return true;
		},
		async archiveGet(ref) {
			if (state.down) throw new TypeError("The network connection was lost.");
			if (ref.kind !== "content") return null;
			return kept.get(ref.sha256)?.slice() ?? null;
		},
	};
	return { kept, state, host };
}

const sandboxes: Sandbox[] = [];
const checks: (() => Promise<void>)[] = [];

export async function removeKnowledgeDevices(): Promise<void> {
	for (const ended of checks.splice(0)) await ended();
	await Promise.all(sandboxes.splice(0).map((s) => s.cleanup()));
}

export async function knowledgeDevice(host: ArchiveHost | null) {
	const sandbox = await createSandbox();
	sandboxes.push(sandbox);
	await sandbox.db
		.insert(project)
		.values({ id: "p1", spaceId: sandbox.spaceId, name: "p1" });
	const folders = fsKnowledgeFolders(sandbox.dataDir);
	const synced = createSyncedDocuments({ db: sandbox.db });
	const archive = createSpaceArchive(sandbox.dataDir);
	if (host) archive.connect(host);
	const locks = createKnowledgeFolderLocks();
	const newSync = (
		options: { locks?: typeof locks; inStep?(): Promise<unknown> } = {},
	) =>
		wireSync({
			db: sandbox.db,
			documents: synced,
			folders,
			archive,
			locks: options.locks ?? locks,
			deviceId: sandbox.deviceId,
			listener: { reconciled: (change) => learnings.reconciled(change) },
			...(options.inStep ? { hosts: { inStep: options.inStep } } : {}),
		});
	const sync = newSync();
	const { documents, status } = sync;
	const told: [string, string][] = [];
	const learnings = wireLearnings({
		access: { openSpace: async () => {} },
		db: sandbox.db,
		keeper: { keeps: async () => true },
		folders,
		documents,
		archive,
		status,
		holds: sync.reconciler,
		notifications: {
			learningsChanged: async (spaceId, projectId) => {
				told.push([spaceId, projectId]);
			},
		},
		flows: { flows: async () => ({}) },
	});
	const newReconciler = (
		options: { locks?: typeof locks; inStep?(): Promise<unknown> } = {},
	) => newSync(options).reconciler;
	const { reconciler } = sync;
	const { reader } = wireFiles({
		dataDir: sandbox.dataDir,
		deviceId: sandbox.deviceId,
		documents,
		status,
		archive,
		notes: learnings,
		sync: reconciler,
		markdown: { isMarkdown, headings: markdownHeadings },
	});
	const dir = folders.folder("p1");
	const document = () => documents.open("p1");
	const checksEnded = () => locks.turnsEnded(dir);
	checks.push(checksEnded);
	return {
		checked: async () => {
			await reader.listing("p1");
			await checksEnded();
			const list = await reader.listing("p1");
			await checksEnded();
			return list;
		},
		sandbox,
		folders,
		documents,
		synced,
		locks,
		newReconciler,
		reconciler,
		reader,
		learnings,
		told,
		dir,
		document,
		entries: async () => (await document()).entries(),
		put: async (path: string, text: string | Uint8Array, at?: number) => {
			const file = join(dir, path);
			await mkdir(dirname(file), { recursive: true });
			await writeFile(file, text);
			if (at !== undefined) await utimes(file, at / 1000, at / 1000);
		},
		read: (path: string) => readFile(join(dir, path), "utf8"),
		has: (path: string) =>
			stat(join(dir, path)).then(
				() => true,
				() => false,
			),
	};
}
type KnowledgeDevice = Awaited<ReturnType<typeof knowledgeDevice>>;

export async function syncKnowledgeDocuments(...devices: KnowledgeDevice[]) {
	const docs = await Promise.all(
		devices.map(
			async (d) => (await d.synced.open(documentName("knowledge", "p1"))).doc,
		),
	);
	for (const from of docs) {
		const update = Y.encodeStateAsUpdate(from);
		for (const to of docs) if (to !== from) Y.applyUpdate(to, update);
	}
}
