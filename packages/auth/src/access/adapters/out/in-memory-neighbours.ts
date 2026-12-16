import type { Role, Space } from "../../../spaces";
import { openRequest } from "../../application/open-request";
import type {
	LocalSessions,
	MemberSpaces,
	PersonSessions,
	SyncDocuments,
} from "../../application/ports";
import type { DocumentOf, SyncDeviceKey } from "../../domain/sync-access";
import type { HostPolicy } from "../../host-access";
import { inMemoryOrganizations } from "./in-memory-organizations";
import {
	inMemorySessionReader,
	type TestSession,
	tokenOf,
} from "./in-memory-session-reader";

export function inMemoryMemberSpaces() {
	const spaces: (Space & { personId: string })[] = [];
	const twin = {
		spaces,
		reads: [] as string[],
		made: [] as string[],
		join(personId: string, space: Space) {
			spaces.push({ ...space, personId });
		},
		async spacesOf(personId: string): Promise<Space[]> {
			twin.reads.push(personId);
			return spaces
				.filter((s) => s.personId === personId)
				.map(({ personId: _, ...space }) => space);
		},
		async ensurePersonalSpace(personId: string) {
			const found = spaces.find((s) => s.personId === personId && s.personal);
			if (found) return found.id;
			twin.made.push(personId);
			const id = `personal-${personId}`;
			twin.join(personId, {
				id,
				name: "Personal",
				personal: true,
				role: "owner",
			});
			return id;
		},
		async roleOf(personId: string, spaceId: string): Promise<Role | null> {
			return (
				spaces.find((s) => s.personId === personId && s.id === spaceId)?.role ??
				null
			);
		},
	};
	return twin satisfies MemberSpaces;
}

export function inMemoryLocalSessions(
	sessions: ReturnType<typeof inMemorySessionReader>,
	personId: string,
) {
	let headers: Headers | null = null;
	const local = (): Headers => {
		headers ??= sessions.signIn(personId);
		return headers;
	};
	const twin = {
		async resolve(request: Headers) {
			const own = tokenOf(request) ? await sessions.read(request) : null;
			if (own) return { session: own, headers: request };
			return { session: await sessions.read(local()), headers: local() };
		},
		async headers(request: Headers) {
			return tokenOf(request) ? request : local();
		},
		async headersOf(personId: string) {
			return sessions.signIn(personId);
		},
	};
	return twin satisfies LocalSessions<TestSession> & PersonSessions;
}

export function inMemoryPersonSessions(
	sessions: ReturnType<typeof inMemorySessionReader>,
) {
	const twin = {
		asked: [] as string[],
		async headersOf(personId: string) {
			twin.asked.push(personId);
			return sessions.signIn(personId);
		},
	};
	return twin satisfies PersonSessions;
}

export function inMemorySyncDocuments(
	localSession: LocalSessions<TestSession>,
	ownerId: string,
) {
	const twin = {
		ownerId,
		localSession,
		policy: undefined as HostPolicy | undefined,
		documents: new Map<string, DocumentOf>(),
		deviceKeys: new Map<string, SyncDeviceKey>(),
		keptOwners: new Map<string, string>(),
		isThisComputer: (peer: string | null) => peer === "this-computer",
		async documentOf(name: string) {
			return twin.documents.get(name) ?? null;
		},
		async keptOwner(name: string) {
			return twin.keptOwners.get(name) ?? null;
		},
		async deviceKey(token: string) {
			return twin.deviceKeys.get(token) ?? null;
		},
	};
	return twin satisfies SyncDocuments<TestSession>;
}

export function inMemoryAccessPorts() {
	const sessionReader = inMemorySessionReader();
	const emails = new Map<string, string>();
	const members = inMemoryMemberSpaces();
	const organizations = inMemoryOrganizations({
		personOf: (headers) => {
			const token = tokenOf(headers);
			return (token && sessionReader.sessions.get(token)?.user.id) || null;
		},
		emailOf: (personId) => emails.get(personId) ?? `${personId}@example.com`,
	});
	let ids = 0;
	const ports = {
		sessionReader,
		members,
		organizations,
		newId: () => `id${++ids}-0000-0000`,
	};
	const local = inMemoryLocalSessions(sessionReader, "owner");
	return {
		...ports,
		emails,
		local,
		documents: inMemorySyncDocuments(local, "owner"),
		openRequest: openRequest<TestSession>(ports),
	};
}
