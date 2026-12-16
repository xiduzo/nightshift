import type { Role, Space } from "../../spaces";
import type { DocumentOf, SyncDeviceKey } from "../domain/sync-access";
import type { HostPolicy } from "../host-access";

export type SessionReader<S> = {
	read(headers: Headers): Promise<S | null>;
};

export type Organizations = {
	setActive(headers: Headers, spaceId: string): Promise<void>;
	create(
		headers: Headers,
		space: { name: string; slug: string },
	): Promise<{ id: string } | null>;
	invite(
		headers: Headers,
		invitation: { email: string; role: Role; spaceId: string },
	): Promise<{ id: string }>;
	cancelInvitation(headers: Headers, invitationId: string): Promise<void>;
	setRole(
		headers: Headers,
		change: { memberId: string; role: Role; spaceId: string },
	): Promise<void>;
	remove(
		headers: Headers,
		member: { memberId: string; spaceId: string },
	): Promise<void>;
	accept(
		headers: Headers,
		invitationId: string,
	): Promise<{ spaceId: string } | null>;
};

/** @filledBy auth/spaces */
export type MemberSpaces = {
	spacesOf(personId: string): Promise<Space[]>;
	ensurePersonalSpace(personId: string): Promise<string>;
	roleOf(personId: string, spaceId: string): Promise<Role | null>;
};

/** @filledBy auth */
export type LocalSessions<S> = {
	resolve(headers: Headers): Promise<{ session: S | null; headers: Headers }>;
	headers(headers: Headers): Promise<Headers>;
};

/** @filledBy devices */
export type SyncDocuments<S> = {
	ownerId: string;
	localSession: LocalSessions<S>;
	isThisComputer(peer: string | null, request: Request): boolean;
	documentOf(documentName: string): Promise<DocumentOf | null>;
	policy?: HostPolicy;
	keptOwner?(documentName: string): Promise<string | null>;
	deviceKey?(token: string): Promise<SyncDeviceKey | null>;
};

/** @filledBy auth */
export type PersonSessions = {
	headersOf(personId: string): Promise<Headers>;
};
