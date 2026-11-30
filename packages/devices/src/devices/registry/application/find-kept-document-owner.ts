import type { DeviceStore } from "./ports";

export type FindKeptDocumentOwnerPorts = {
	store: Pick<DeviceStore, "paired">;
	documentPrefix: string;
};

export type FindKeptDocumentOwner = { documentName: string };

export const findKeptDocumentOwner =
	(ports: FindKeptDocumentOwnerPorts) =>
	async (request: FindKeptDocumentOwner): Promise<string | null> => {
		const { documentName } = request;
		const prefix = ports.documentPrefix;
		if (!documentName.startsWith(prefix)) return null;
		const found = await ports.store.paired(documentName.slice(prefix.length));
		if (!found || found.revokedAt || found.homeHost === null) return null;
		return found.ownerId;
	};
