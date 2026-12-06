import {
	type Auth,
	type SyncAuthorize,
	type SyncSetup,
	wireAccess,
} from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import type { SyncedDocuments } from "@nightshift/engine";
import type * as Y from "yjs";
import type { DeviceRegistry } from "../../../registry";

export type KeptDocuments = {
	has(name: string): boolean | Promise<boolean>;
	fetch(name: string): Promise<Uint8Array | null>;
	store(name: string, state: Uint8Array): Promise<void>;
};

export type HeldServedDocument = { doc: Y.Doc; release(): void };

export type ServedDocuments = {
	document(name: string): Y.Doc | null | Promise<Y.Doc | null>;
	hold(name: string): Promise<HeldServedDocument | null>;
	kept?: KeptDocuments;
	authorize: SyncAuthorize;
};

type SessionAccess = {
	auth: Auth;
} & Pick<SyncSetup, "localSession" | "ownerId" | "isThisComputer" | "policy">;

export function servedDocuments(deps: {
	db: Database;
	documents: Pick<SyncedDocuments, "find" | "documentOf" | "hold">;
	rows: Omit<KeptDocuments, "has">;
	registry: Pick<DeviceRegistry, "keptDocumentOwner">;
	deviceKey: NonNullable<SyncSetup["deviceKey"]>;
	sessions: SessionAccess;
}): ServedDocuments {
	const keptOwner = (name: string) => deps.registry.keptDocumentOwner(name);
	const { auth, ...setup } = deps.sessions;
	return {
		document: async (name) => (await deps.documents.find(name))?.doc ?? null,
		async hold(name) {
			if ((await deps.documents.find(name)) === null) return null;
			const held = await deps.documents.hold(name);
			return {
				doc: held.document.doc,
				release: () => held.release({ soon: true }),
			};
		},
		kept: {
			has: async (name) => (await keptOwner(name)) !== null,
			...deps.rows,
		},
		authorize: wireAccess({ auth, db: deps.db }).authorizeDocuments({
			...setup,
			documentOf: (name) => deps.documents.documentOf(name),
			keptOwner,
			deviceKey: deps.deviceKey,
		}),
	};
}
