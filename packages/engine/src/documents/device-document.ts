import type { Database } from "@nightshift/db";
import { clone } from "@nightshift/db/schema";
import { localZone, now } from "@nightshift/time";
import { eq } from "drizzle-orm";
import type * as Y from "yjs";
import {
	createSyncedDocuments,
	documentName,
	type SyncedDocuments,
} from "./synced-documents";
import type { PersistedDocument } from "./ydoc";

export type DeviceDocument = PersistedDocument & {
	readonly profiles: Y.Map<unknown>;
	readonly cliTools: Y.Map<unknown>;
	readonly connections: Y.Map<unknown>;
	readonly settings: Y.Map<unknown>;
	readonly facts: Y.Map<unknown>;
	readonly offers: Y.Map<unknown>;
};

export type DeviceFacts = {
	name: string;
	platform: string;
	harnesses: Record<string, string | null>;
	programs: string[];
	secrets: { name: string; setAt: number | null }[];
	secretsUsedAt: Record<string, number>;
	clones: { projectId: string; path: string }[];
	timeZone: string;
	checkedAt: number;
};

export function deviceDocumentName(deviceId: string): string {
	return documentName("device", deviceId);
}

export async function openDeviceDocument(options: {
	db: Database;
	deviceId: string;
	documents?: SyncedDocuments;
}): Promise<DeviceDocument> {
	const { db, deviceId } = options;
	const documents = options.documents ?? createSyncedDocuments({ db });
	const persisted = await documents.open(deviceDocumentName(deviceId));
	const { doc } = persisted;
	const document: DeviceDocument = {
		...persisted,
		profiles: doc.getMap("profiles"),
		cliTools: doc.getMap("cliTools"),
		connections: doc.getMap("connections"),
		settings: doc.getMap("settings"),
		facts: doc.getMap("facts"),
		offers: doc.getMap("offers"),
	};

	const meta = doc.getMap("meta");
	if (meta.get("deviceId") === undefined) {
		await document.change(() => {
			meta.set("deviceId", deviceId);
		});
	}
	return document;
}

export function setDeviceFacts(
	document: DeviceDocument,
	facts: Partial<DeviceFacts>,
): Promise<void> {
	const changed = Object.entries(facts).filter(
		([key, value]) =>
			key !== "checkedAt" &&
			JSON.stringify(document.facts.get(key)) !== JSON.stringify(value),
	);
	if (changed.length === 0) return Promise.resolve();
	return document.change(() => {
		for (const [key, value] of changed) document.facts.set(key, value);
		document.facts.set("checkedAt", facts.checkedAt ?? now());
	});
}

export async function refreshDeviceFacts(options: {
	db: Database;
	document: DeviceDocument;
	deviceId: string;
	name: string;
	harnesses: () => Record<string, string | null>;
	programs: () => Promise<string[]>;
}): Promise<void> {
	const { db, document, deviceId } = options;
	const clones = await db
		.select({ projectId: clone.projectId, path: clone.path })
		.from(clone)
		.where(eq(clone.deviceId, deviceId))
		.orderBy(clone.path);
	await setDeviceFacts(document, {
		name: options.name,
		platform: process.platform,
		harnesses: options.harnesses(),
		programs: await options.programs(),
		clones,
		timeZone: localZone(),
		checkedAt: now(),
	});
}

export function mapView<T>(
	document: Pick<PersistedDocument, "revision">,
	map: Y.Map<unknown>,
	read: () => T,
): () => T {
	let cached: { revision: number; value: T } | null = null;
	return () => {
		const revision = document.revision(map);
		if (cached?.revision !== revision) cached = { revision, value: read() };
		return cached.value;
	};
}
