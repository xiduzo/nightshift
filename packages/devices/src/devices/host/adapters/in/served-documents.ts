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

export type ServedDocuments = {
	document(name: string): Y.Doc | null | Promise<Y.Doc | null>;
	kept?: KeptDocuments;
	authorize: SyncAuthorize;
};

type SessionAccess = {
	auth: Auth;
} & Pick<SyncSetup, "localSession" | "ownerId" | "isThisComputer" | "policy">;

export function servedDocuments(deps: {
	db: Database;
	documents: Pick<SyncedDocuments, "find" | "documentOf">;
	rows: Omit<KeptDocuments, "has">;
	registry: Pick<DeviceRegistry, "keptDocumentOwner">;
	deviceKey: NonNullable<SyncSetup["deviceKey"]>;
	sessions: SessionAccess;
}): ServedDocuments {
	const keptOwner = (name: string) => deps.registry.keptDocumentOwner(name);
	const { auth, ...setup } = deps.sessions;
	return {
		document: async (name) => (await deps.documents.find(name))?.doc ?? null,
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
