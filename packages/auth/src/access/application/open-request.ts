import { Refusal } from "@nightshift/refusal";
import {
	type Permissions,
	type Role,
	roleAllows,
	type Space,
} from "../../spaces";
import { type SessionOf, SIGNED_OUT } from "../domain/space-access";
import { spaceSlug } from "../domain/space-slug";
import { type HostAccess, type HostPolicy, hostAccess } from "../host-access";
import type {
	LocalSessions,
	MemberSpaces,
	Organizations,
	SessionReader,
} from "./ports";

export type RequestAccessOf<S> = {
	session: S | null;
	spaceId: string | null;
	headers: Headers;
	hostAccess: HostAccess;
	can(permissions: Permissions, inSpace?: string): Promise<boolean>;
	roleIn(spaceId: string): Promise<Role | null>;
	setActiveSpace(spaceId: string): Promise<void>;
	createSpace(name: string): Promise<{ id: string }>;
	members: {
		invite(email: string, role: Role): Promise<{ id: string }>;
		cancelInvitation(invitationId: string): Promise<void>;
		setRole(memberId: string, role: Role): Promise<void>;
		remove(memberId: string): Promise<void>;
		accept(invitationId: string): Promise<{ spaceId: string }>;
	};
};

export type OpenRequestPorts<S> = {
	sessionReader: SessionReader<S>;
	members: Pick<MemberSpaces, "spacesOf" | "ensurePersonalSpace">;
	organizations: Organizations;
	newId: () => string;
};

export type OpenRequest<S> = {
	headers: Headers;
	local: LocalSessions<S> | null;
	policy: HostPolicy;
};

export const openRequest =
	<S extends SessionOf>(ports: OpenRequestPorts<S>) =>
	async (request: OpenRequest<S>): Promise<RequestAccessOf<S>> => {
		const { local, policy } = request;
		const resolved = local
			? await local.resolve(request.headers)
			: {
					session: await ports.sessionReader.read(request.headers),
					headers: request.headers,
				};
		const { session } = resolved;
		const personId = session?.user.id ?? null;
		const { organizations } = ports;

		let memberships: Promise<Space[]> | null = null;
		const spaces = () => {
			memberships ??= personId
				? ports.members.spacesOf(personId)
				: Promise.resolve([]);
			return memberships;
		};
		const changed = <T>(result: T): T => {
			memberships = null;
			return result;
		};

		const spaceId = session
			? await workingSpace(ports, session.session, await spaces())
			: null;
		const inSpace = () => {
			if (!spaceId) {
				throw new Refusal("signed-out", SIGNED_OUT.message);
			}
			return spaceId;
		};
		const headers = resolved.headers;
		return {
			session,
			spaceId,
			headers,
			hostAccess: hostAccess(policy, {
				session,
				fromThisComputer: local !== null,
			}),
			async can(permissions, inSpace) {
				const space = inSpace ?? spaceId;
				if (!space || !session) return false;
				const role = (await spaces()).find((s) => s.id === space)?.role;
				return role !== undefined && roleAllows(role, permissions);
			},
			async roleIn(space) {
				if (!session) return null;
				return (await spaces()).find((s) => s.id === space)?.role ?? null;
			},
			async setActiveSpace(id) {
				await organizations.setActive(headers, id);
			},
			members: {
				async invite(email, role) {
					const created = await organizations.invite(headers, {
						email,
						role,
						spaceId: inSpace(),
					});
					return { id: created.id };
				},
				async cancelInvitation(invitationId) {
					await organizations.cancelInvitation(headers, invitationId);
				},
				async setRole(memberId, role) {
					await organizations
						.setRole(headers, { memberId, role, spaceId: inSpace() })
						.then(changed);
				},
				async remove(memberId) {
					await organizations
						.remove(headers, { memberId, spaceId: inSpace() })
						.then(changed);
				},
				async accept(invitationId) {
					const accepted = await organizations
						.accept(headers, invitationId)
						.then(changed);
					if (!accepted) throw new Error("Could not accept the invitation.");
					return { spaceId: accepted.spaceId };
				},
			},
			async createSpace(name) {
				const created = await organizations
					.create(headers, {
						name,
						slug: spaceSlug(name, ports.newId().slice(0, 8)),
					})
					.then(changed);
				if (!created) throw new Error("Could not create the Space.");
				return { id: created.id };
			},
		};
	};

async function workingSpace(
	ports: Pick<OpenRequestPorts<unknown>, "members">,
	session: SessionOf["session"],
	spaces: Space[],
): Promise<string> {
	const active = session.activeOrganizationId;
	if (active && spaces.some((s) => s.id === active)) return active;
	return (
		spaces.find((s) => s.personal)?.id ??
		(await ports.members.ensurePersonalSpace(session.userId))
	);
}
