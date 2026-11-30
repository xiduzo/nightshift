import { wireSpaces } from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import { clone, project } from "@nightshift/db/schema";
import { asDate, instant, instantOrNull, now } from "@nightshift/time";
import { eq, inArray } from "drizzle-orm";
import type * as Y from "yjs";
import { z } from "zod";
import type { DeviceDirectory } from "../../contract";
import {
	createSyncedDocuments,
	documentId,
	documentName,
	type SyncedDocuments,
} from "../synced-documents";
import type { PersistedDocument } from "../ydoc";

export type SpaceDocument = PersistedDocument & {
	readonly spaceId: string;
	readonly hostedElsewhere: boolean;
	readonly projects: Y.Map<unknown>;
	readonly clones: Y.Map<unknown>;
	readonly devices: Y.Map<unknown>;
	readonly offers: Y.Map<unknown>;
	readonly members: Y.Map<unknown>;
	readonly policy: Y.Map<unknown>;
};

export const spaceProjectSchema = z.object({
	name: z.string().min(1),
	remote: z.string().nullable(),
	folder: z.boolean(),
	createdAt: z.number(),
	removedAt: z.number().nullable(),
	updatedAt: z.number(),
});
export type SpaceProject = z.infer<typeof spaceProjectSchema>;

const spaceCloneSchema = z.object({
	projectId: z.string(),
	deviceId: z.string(),
	addedAt: z.number(),
});
export type SpaceClone = z.infer<typeof spaceCloneSchema>;

const spaceDeviceSchema = z.object({
	name: z.string(),
	updatedAt: z.number(),
});

export type SpaceMember = { name: string; role: string };

export function memberRole(
	document: Pick<SpaceDocument, "members">,
	personId: string,
): string | null {
	const entry = document.members.get(personId) as
		| Partial<SpaceMember>
		| undefined;
	return typeof entry?.role === "string" ? entry.role : null;
}

export function memberName(
	document: SpaceDocument,
	personId: string,
): string | null {
	const entry = document.members.get(personId) as
		| Partial<SpaceMember>
		| undefined;
	return typeof entry?.name === "string" ? entry.name : null;
}

export function deviceNameIn(
	document: SpaceDocument,
	deviceId: string,
): string | null {
	const named = spaceDeviceSchema.safeParse(document.devices.get(deviceId));
	return named.success ? named.data.name : null;
}

export function spaceUsageOn(document: SpaceDocument): boolean {
	return document.policy.get("usage") !== false;
}

export async function setSpaceUsage(
	document: SpaceDocument,
	enabled: boolean,
): Promise<void> {
	await document.change(() => {
		document.policy.set("usage", enabled);
	});
}

export function spaceDocumentName(spaceId: string): string {
	return documentName("space", spaceId);
}

export const cloneKey = (projectId: string, deviceId: string) =>
	`${projectId}/${deviceId}`;

export function spaceProjects(
	document: SpaceDocument,
): Map<string, SpaceProject> {
	const projects = new Map<string, SpaceProject>();
	for (const [id, value] of document.projects.entries()) {
		const parsed = spaceProjectSchema.safeParse(value);
		if (parsed.success) projects.set(id, parsed.data);
	}
	return projects;
}

export function projectClones(
	document: SpaceDocument,
	projectId: string,
): { deviceId: string; deviceName: string | null }[] {
	const clones: SpaceClone[] = [];
	for (const value of document.clones.values()) {
		const parsed = spaceCloneSchema.safeParse(value);
		if (parsed.success && parsed.data.projectId === projectId) {
			clones.push(parsed.data);
		}
	}
	return clones
		.sort((a, b) => a.addedAt - b.addedAt)
		.map(({ deviceId }) => {
			const named = spaceDeviceSchema.safeParse(document.devices.get(deviceId));
			return {
				deviceId,
				deviceName: named.success ? named.data.name : null,
			};
		});
}

export function withoutFolder(
	document: SpaceDocument,
	projectId: string,
): boolean {
	const parsed = spaceProjectSchema.safeParse(document.projects.get(projectId));
	return parsed.success && !parsed.data.folder;
}

export function recordClone(
	document: SpaceDocument,
	clone: { projectId: string; deviceId: string; deviceName: string },
): void {
	if (withoutFolder(document, clone.projectId)) return;
	const key = cloneKey(clone.projectId, clone.deviceId);
	if (!document.clones.has(key)) {
		document.clones.set(key, {
			projectId: clone.projectId,
			deviceId: clone.deviceId,
			addedAt: now(),
		} satisfies SpaceClone);
	}
	const named = spaceDeviceSchema.safeParse(
		document.devices.get(clone.deviceId),
	);
	if (!named.success || named.data.name !== clone.deviceName) {
		document.devices.set(clone.deviceId, {
			name: clone.deviceName,
			updatedAt: now(),
		});
	}
}

export function deviceEntries(
	document: SpaceDocument,
	deviceId: string,
): { clones: string[]; projectIds: string[]; named: boolean } {
	const clones: string[] = [];
	const projectIds: string[] = [];
	for (const [key, value] of document.clones.entries()) {
		const parsed = spaceCloneSchema.safeParse(value);
		if (parsed.success && parsed.data.deviceId === deviceId) {
			clones.push(key);
			projectIds.push(parsed.data.projectId);
		}
	}
	return { clones, projectIds, named: document.devices.has(deviceId) };
}

export type SpaceDocuments = {
	open(spaceId: string): Promise<SpaceDocument>;
	openAll(): Promise<SpaceDocument[]>;
	mirrorMembers(spaceId: string): Promise<void>;
	remove(spaceId: string): Promise<void>;
	flush(): Promise<void>;
};

export function createSpaceDocuments(options: {
	db: Database;
	directory: Pick<DeviceDirectory, "names" | "hostedElsewhere">;
	documents?: SyncedDocuments;
	onProjected?: (spaceId: string) => void;
}): SpaceDocuments {
	const { db, directory, onProjected } = options;
	const documents = options.documents ?? createSyncedDocuments({ db });

	async function viewOf(persisted: PersistedDocument): Promise<SpaceDocument> {
		const spaceId = documentId("space", persisted.name) as string;
		const { doc } = persisted;
		return {
			...persisted,
			spaceId,
			hostedElsewhere: await directory.hostedElsewhere(spaceId),
			projects: doc.getMap("projects"),
			clones: doc.getMap("clones"),
			devices: doc.getMap("devices"),
			offers: doc.getMap("offers"),
			members: doc.getMap("members"),
			policy: doc.getMap("policy"),
		};
	}

	documents.handle("space", {
		async opened(persisted) {
			const document = await viewOf(persisted);
			if (!document.hostedElsewhere) {
				await importRows(db, directory, document);
				await mirror(db, document);
			} else {
				await projectSpace(db, document);
			}
		},
		async stored(persisted) {
			const document = await viewOf(persisted);
			if (await projectSpace(db, document)) onProjected?.(document.spaceId);
		},
	});

	async function open(spaceId: string): Promise<SpaceDocument> {
		return viewOf(await documents.open(spaceDocumentName(spaceId)));
	}

	return {
		open,
		async openAll() {
			const spaces = new Set<string>();
			for (const id of await wireSpaces({ db }).listSpaceIds()) spaces.add(id);
			for (const row of await db
				.selectDistinct({ id: project.spaceId })
				.from(project)) {
				spaces.add(row.id);
			}
			return Promise.all([...spaces].map(open));
		},
		async mirrorMembers(spaceId) {
			const document = await open(spaceId);
			if (!document.hostedElsewhere) await mirror(db, document);
		},
		async remove(spaceId) {
			const [kept] = await db
				.select({ id: project.id })
				.from(project)
				.where(eq(project.spaceId, spaceId))
				.limit(1);
			if (kept || (await wireSpaces({ db }).listSpaceIds()).includes(spaceId)) {
				throw new Error(`The Space ${spaceId} is still here.`);
			}
			await documents.remove(spaceDocumentName(spaceId));
		},
		flush: () => documents.flush(),
	};
}

async function importRows(
	db: Database,
	directory: Pick<DeviceDirectory, "names">,
	document: SpaceDocument,
) {
	const meta = document.doc.getMap("meta");
	if (meta.get("importedAt") !== undefined) return;
	const projects = await db
		.select()
		.from(project)
		.where(eq(project.spaceId, document.spaceId));
	const rows = await db
		.select({
			projectId: clone.projectId,
			deviceId: clone.deviceId,
			createdAt: clone.createdAt,
		})
		.from(clone)
		.where(eq(clone.spaceId, document.spaceId));
	const names = await directory.names([
		...new Set(rows.map((r) => r.deviceId)),
	]);
	const clones = rows.flatMap((row) => {
		const deviceName = names.get(row.deviceId);
		return deviceName === undefined ? [] : [{ ...row, deviceName }];
	});
	await document.change(() => {
		meta.set("spaceId", document.spaceId);
		meta.set("importedAt", now());
		for (const row of projects) {
			if (document.projects.has(row.id)) continue;
			document.projects.set(row.id, projectEntry(row));
		}
		for (const row of clones) {
			const key = cloneKey(row.projectId, row.deviceId);
			if (document.clones.has(key)) continue;
			document.clones.set(key, {
				projectId: row.projectId,
				deviceId: row.deviceId,
				addedAt: instant(row.createdAt),
			} satisfies SpaceClone);
			if (!document.devices.has(row.deviceId)) {
				document.devices.set(row.deviceId, {
					name: row.deviceName,
					updatedAt: now(),
				});
			}
		}
	});
}

export function projectEntry(row: typeof project.$inferSelect): SpaceProject {
	return {
		name: row.name,
		remote: row.remote,
		folder: row.folder,
		createdAt: instant(row.createdAt),
		removedAt: instantOrNull(row.removedAt),
		updatedAt: now(),
	};
}

export async function projectSpace(
	db: Database,
	document: SpaceDocument,
): Promise<boolean> {
	const entries = spaceProjects(document);
	if (entries.size === 0) return false;
	let changed = false;
	const rows = new Map(
		(
			await db
				.select()
				.from(project)
				.where(inArray(project.id, [...entries.keys()]))
		).map((row) => [row.id, row]),
	);
	for (const [id, entry] of entries) {
		const row = rows.get(id);
		const removedAt = entry.removedAt === null ? null : asDate(entry.removedAt);
		try {
			if (!row) {
				await db.insert(project).values({
					id,
					spaceId: document.spaceId,
					name: entry.name,
					remote: entry.remote,
					folder: entry.folder,
					createdAt: asDate(entry.createdAt),
					removedAt,
				});
				changed = true;
				continue;
			}
			if (row.spaceId !== document.spaceId) continue;
			if (
				row.name === entry.name &&
				row.remote === entry.remote &&
				row.folder === entry.folder &&
				instantOrNull(row.removedAt) === entry.removedAt
			) {
				continue;
			}
			await db
				.update(project)
				.set({
					name: entry.name,
					remote: entry.remote,
					folder: entry.folder,
					removedAt,
				})
				.where(eq(project.id, id));
			changed = true;
		} catch (error) {
			console.error(
				`The project ${id} of ${document.name} was not written:`,
				error,
			);
		}
	}
	return changed;
}

async function mirror(db: Database, document: SpaceDocument): Promise<void> {
	const rows = await wireSpaces({ db }).members.listRoster({
		spaceId: document.spaceId,
	});
	const members = new Map<string, SpaceMember>(
		rows.map((row) => [row.id, { name: row.name, role: row.role }]),
	);
	const same =
		members.size === document.members.size &&
		[...members].every(
			([id, entry]) =>
				JSON.stringify(document.members.get(id)) === JSON.stringify(entry),
		);
	if (same) return;
	await document.change(() => {
		for (const id of [...document.members.keys()]) {
			if (!members.has(id)) document.members.delete(id);
		}
		for (const [id, entry] of members) {
			if (JSON.stringify(document.members.get(id)) !== JSON.stringify(entry)) {
				document.members.set(id, entry);
			}
		}
	});
}
