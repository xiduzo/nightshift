import { isDeviceKey } from "../../devices";
import { type Permissions, roleAllows } from "../../spaces";
import type { SessionOf } from "../domain/space-access";
import type {
	SpaceDocumentOf,
	SyncAccess,
	SyncGrant,
	SyncRequest,
} from "../domain/sync-access";
import { OPEN_HOST } from "../host-access";
import type { OpenRequest, RequestAccessOf } from "./open-request";
import type { MemberSpaces, SyncDocuments } from "./ports";

const FLOW_WRITE: Permissions = {
	flow: ["save", "remove"],
	schedule: ["save"],
};

const KNOWLEDGE_WRITE: Permissions = { run: ["start"] };

const DEVICE_WRITE: Record<SpaceDocumentOf["kind"], Permissions | null> = {
	space: null,
	flows: FLOW_WRITE,
	knowledge: KNOWLEDGE_WRITE,
};

export type AuthorizeDocumentPorts<S> = {
	members: Pick<MemberSpaces, "roleOf">;
	documents: SyncDocuments<S>;
	openRequest: (request: OpenRequest<S>) => Promise<RequestAccessOf<S>>;
};

export const authorizeDocument =
	<S extends SessionOf>(ports: AuthorizeDocumentPorts<S>) =>
	async (request: SyncRequest): Promise<SyncAccess | SyncGrant> => {
		const { documents } = ports;
		const ownerOf = async (documentName: string) =>
			(await documents.keptOwner?.(documentName)) ?? documents.ownerId;

		const spaceAccess = async (
			personId: string,
			space: SpaceDocumentOf,
			device = false,
		): Promise<SyncAccess> => {
			const role = await ports.members.roleOf(personId, space.spaceId);
			if (role === null) return false;
			const needs = DEVICE_WRITE[space.kind];
			return device && needs && roleAllows(role, needs) ? "write" : "read";
		};

		const { documentName, token, peer } = request;
		const document = await documents.documentOf(documentName);
		if (!document) return false;
		if (isDeviceKey(token)) {
			const key = await documents.deviceKey?.(token);
			if (!key) return false;
			const context = { deviceId: key.deviceId };
			if (document.kind === "device") {
				const owners =
					key.home && (await ownerOf(documentName)) === key.personId;
				if (!owners) return false;
				return {
					access: document.deviceId === key.deviceId ? "write" : "read",
					context,
				};
			}
			const access = await spaceAccess(key.personId, document, true);
			return access ? { access, context } : false;
		}
		const local = documents.isThisComputer(peer, request.request);
		const { session, hostAccess } = await ports.openRequest({
			headers: request.request.headers,
			local: local ? documents.localSession : null,
			policy: documents.policy ?? OPEN_HOST,
		});
		if (!session || !hostAccess.allowed) return false;
		if (document.kind === "device") {
			return session.user.id === (await ownerOf(documentName))
				? "write"
				: false;
		}
		return spaceAccess(session.user.id, document);
	};
