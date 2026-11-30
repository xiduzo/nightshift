export type SyncAccess = "write" | "read" | false;

export type SyncGrant = {
	access: Exclude<SyncAccess, false>;
	context: Record<string, unknown>;
};

export type SyncRequest = {
	documentName: string;
	token: string;
	peer: string | null;
	request: Request;
};

export type SyncAuthorize = (
	request: SyncRequest,
) => SyncAccess | SyncGrant | Promise<SyncAccess | SyncGrant>;

export type DocumentOf =
	| { kind: "device"; deviceId: string }
	| { kind: "space" | "flows" | "knowledge"; spaceId: string };

export type SpaceDocumentOf = Exclude<DocumentOf, { kind: "device" }>;

export type SyncDeviceKey = {
	deviceId: string;
	personId: string;
	home: boolean;
};
