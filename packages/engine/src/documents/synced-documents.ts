import type { DocumentOf } from "@nightshift/auth";
import { wireSpaces } from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import { project, ydoc } from "@nightshift/db/schema";
import { eq } from "drizzle-orm";
import {
	type HeldDocument,
	ON_DEMAND_IDLE_MS,
	type OnDemandPeer,
	onDemandDocuments,
} from "./on-demand";
import { openPersistedDocument, type PersistedDocument } from "./ydoc";

export type SyncedDocuments = {
	open(name: string): Promise<PersistedDocument>;
	hold(name: string): Promise<HeldDocument>;
	generation(name: string): number;
	find(name: string): Promise<PersistedDocument | null>;
	documentOf(name: string): Promise<DocumentOf | null>;
	ofSpace(spaceId: string): Promise<PersistedDocument[]>;
	openAll(): Promise<void>;
	onDemandOf(spaceId: string): Promise<string[]>;
	shareOnDemand(peer: OnDemandPeer): void;
	handle(
		kind: DocumentKind,
		hooks: {
			opened?(document: PersistedDocument): Promise<void>;
			stored?(document: PersistedDocument): Promise<void>;
		},
	): void;
	watchStored(
		hook: (document: PersistedDocument) => Promise<void> | void,
	): void;
	remove(name: string): Promise<void>;
	flush(): Promise<void>;
	close(): Promise<void>;
};

const KINDS = {
	device: { prefix: "device:", label: "The Device document" },
	"device-copy": {
		prefix: "device-copy:",
		label: "The copy of the Device document",
	},
	space: { prefix: "space:", label: "The Space document" },
	flows: { prefix: "flows:", label: "The flow document" },
	"flows-history": { prefix: "flows-history:", label: "The flow history" },
	knowledge: { prefix: "knowledge:", label: "The knowledge document" },
} as const;

export type DocumentKind = keyof typeof KINDS;

const PROJECT_KINDS = ["flows", "flows-history", "knowledge"] as const;

const ON_DEMAND: readonly DocumentKind[] = ["flows-history"];

const ALWAYS_OPEN = PROJECT_KINDS.filter((kind) => !ON_DEMAND.includes(kind));

const ORIGINS = Object.fromEntries(
	Object.keys(KINDS).map((kind) => [kind, Symbol(`${kind}-document-owner`)]),
) as Record<DocumentKind, symbol>;

export function documentName(kind: DocumentKind, id: string): string {
	return `${KINDS[kind].prefix}${id}`;
}

export function documentKind(
	name: string,
): { kind: DocumentKind; id: string } | null {
	for (const [kind, { prefix }] of Object.entries(KINDS)) {
		if (!name.startsWith(prefix)) continue;
		const id = name.slice(prefix.length);
		return id === "" ? null : { kind: kind as DocumentKind, id };
	}
	return null;
}

export function documentId(kind: DocumentKind, name: string): string | null {
	const found = documentKind(name);
	return found?.kind === kind ? found.id : null;
}

export function createSyncedDocuments(options: {
	db: Database;
	onStored?: (document: PersistedDocument) => Promise<void> | void;
	idleMs?: number;
}): SyncedDocuments {
	const { db } = options;
	const opening = new Map<string, Promise<PersistedDocument>>();
	const opened = new Map<string, PersistedDocument>();
	const onDemand = onDemandDocuments({
		idleMs: options.idleMs ?? ON_DEMAND_IDLE_MS,
		drop(name) {
			opening.delete(name);
			opened.delete(name);
		},
	});
	const hooks = new Map<
		DocumentKind,
		Parameters<SyncedDocuments["handle"]>[1]
	>();
	let watch = options.onStored ?? (() => undefined);

	async function openOne(
		name: string,
		kind: DocumentKind,
	): Promise<PersistedDocument> {
		const holder: { document?: PersistedDocument } = {};
		const document = await openPersistedDocument({
			db,
			name,
			origin: ORIGINS[kind],
			label: KINDS[kind].label,
			afterStore: async () => {
				const stored = hooks.get(kind)?.stored;
				if (holder.document && stored) await stored(holder.document);
				if (holder.document) await watch(holder.document);
			},
		});
		holder.document = document;
		await hooks.get(kind)?.opened?.(document);
		opened.set(name, document);
		if (ON_DEMAND.includes(kind)) onDemand.opened(document, ORIGINS[kind]);
		if (kind === "flows") openHistoryOnArrival(document);
		return document;
	}

	function openHistoryOnArrival(flows: PersistedDocument) {
		const history = documentName(
			"flows-history",
			documentId("flows", flows.name) as string,
		);
		flows.doc.on("update", (_update: Uint8Array, origin: unknown) => {
			if (origin === ORIGINS.flows) return;
			open(history).catch((error: unknown) => {
				console.error(`${history} was not opened:`, error);
			});
		});
	}

	function open(name: string): Promise<PersistedDocument> {
		let found = opening.get(name);
		if (!found) {
			const kind = documentKind(name)?.kind;
			if (!kind) return Promise.reject(new Error(`No document ${name}.`));
			const closing = onDemand.closing(name);
			found = closing
				? closing.then(() => openOne(name, kind))
				: openOne(name, kind);
			opening.set(name, found);
			found.catch(() => opening.delete(name));
		}
		return found.then((document) => {
			onDemand.used(name);
			return document;
		});
	}

	async function hold(name: string): Promise<HeldDocument> {
		for (;;) {
			const document = await open(name);
			if (opened.get(name) !== document) continue;
			const release = onDemand.hold(name);
			await onDemand.settled(name);
			return { document, release };
		}
	}

	async function projectSpace(projectId: string): Promise<string | null> {
		const [row] = await db
			.select({ spaceId: project.spaceId })
			.from(project)
			.where(eq(project.id, projectId));
		return row?.spaceId ?? null;
	}

	async function spaces(): Promise<string[]> {
		const found = new Set(await wireSpaces({ db }).listSpaceIds());
		for (const row of await db
			.selectDistinct({ id: project.spaceId })
			.from(project)) {
			found.add(row.id);
		}
		return [...found];
	}

	async function projectDocuments(projectIds: readonly string[]) {
		return Promise.all(
			[...projectIds]
				.sort()
				.flatMap((id) =>
					ALWAYS_OPEN.map((kind) => open(documentName(kind, id))),
				),
		);
	}

	async function projectsOf(spaceId: string): Promise<string[]> {
		const rows = await db
			.select({ id: project.id })
			.from(project)
			.where(eq(project.spaceId, spaceId));
		return rows.map((row) => row.id).sort();
	}

	function onDemandNames(projectIds: readonly string[]): string[] {
		return projectIds.flatMap((id) =>
			ON_DEMAND.map((kind) => documentName(kind, id)),
		);
	}

	return {
		open,
		hold,
		generation: (name) => onDemand.generation(name),
		async find(name) {
			const known = opened.get(name);
			if (known) {
				onDemand.used(name);
				return known;
			}
			const found = documentKind(name);
			if (!found) return null;
			if (found.kind === "space") {
				return (await spaces()).includes(found.id) ? open(name) : null;
			}
			if (!(PROJECT_KINDS as readonly string[]).includes(found.kind)) {
				return null;
			}
			return (await projectSpace(found.id)) !== null ? open(name) : null;
		},
		async documentOf(name) {
			const found = documentKind(name);
			if (!found) return null;
			if (found.kind === "device")
				return { kind: "device", deviceId: found.id };
			if (found.kind === "space") return { kind: "space", spaceId: found.id };
			if (found.kind === "device-copy") return null;
			const spaceId = await projectSpace(found.id);
			if (spaceId === null) return null;
			return {
				kind: found.kind === "knowledge" ? "knowledge" : "flows",
				spaceId,
			};
		},
		async ofSpace(spaceId) {
			const space = await open(documentName("space", spaceId));
			await space.flush();
			const ids = await projectsOf(spaceId);
			const kept = await projectDocuments(ids);
			const wanted = onDemandNames(ids).filter((name) => onDemand.isOpen(name));
			const asked = wanted.flatMap((name) => opened.get(name) ?? []);
			return [space, ...kept, ...asked];
		},
		async onDemandOf(spaceId) {
			return onDemandNames(await projectsOf(spaceId));
		},
		shareOnDemand(peer) {
			onDemand.share(peer);
		},
		async openAll() {
			await Promise.all(
				(await spaces()).map((id) => open(documentName("space", id))),
			);
			const rows = await db.select({ id: project.id }).from(project);
			await projectDocuments(rows.map((r) => r.id));
		},
		handle(kind, next) {
			hooks.set(kind, next);
		},
		watchStored(hook) {
			watch = hook;
		},
		async remove(name) {
			const pending = opening.get(name);
			opening.delete(name);
			opened.delete(name);
			onDemand.forget(name);
			await onDemand.closing(name)?.catch(() => undefined);
			const document = await pending?.catch(() => null);
			await document?.close();
			await db.delete(ydoc).where(eq(ydoc.name, name));
		},
		async flush() {
			await Promise.all([...opened.values()].map((d) => d.flush()));
		},
		async close() {
			onDemand.stop();
			await Promise.all([...opened.values()].map((d) => d.close()));
			await onDemand.closed();
			opened.clear();
			opening.clear();
		},
	};
}
