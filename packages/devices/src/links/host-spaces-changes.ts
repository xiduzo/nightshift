import { personalSpaceName } from "@nightshift/auth";
import type { ListedSpace } from "../contract";

export type KeptHostSpace = {
	spaceId: string;
	hostId: string;
	name: string;
	role: string;
	personal: boolean;
	left: boolean;
};

export type HostSpaceMembership = {
	id: string | null;
	role: string;
};

export type HostSpaceState = {
	host: { id: string; name: string };
	listed: readonly ListedSpace[];
	kept: readonly KeptHostSpace[];
	own: ReadonlySet<string>;
	memberships: ReadonlyMap<string, HostSpaceMembership>;
	ownPersonal: string | null;
};

export type MembershipChange =
	| { kind: "add"; role: string }
	| { kind: "role"; membershipId: string | null; role: string };

export type HostSpaceChange =
	| {
			kind: "take";
			space: KeptHostSpace;
			membership: MembershipChange | null;
	  }
	| {
			kind: "leave";
			spaceIds: string[];
	  };

export function hostSpaceChanges(state: HostSpaceState): HostSpaceChange[] {
	const { host } = state;
	const kept = new Map(state.kept.map((row) => [row.spaceId, row]));
	const memberships = new Map(state.memberships);
	const changes: HostSpaceChange[] = [];
	for (const listed of state.listed) {
		const row = kept.get(listed.id);
		if (state.own.has(listed.id) && !row) continue;
		if (row && row.hostId !== host.id) continue;
		const name = !listed.personal
			? listed.name
			: personalSpaceName(
					listed.id === state.ownPersonal ? undefined : host.name,
				);
		const membership = memberships.get(listed.id);
		if (
			row?.left === false &&
			row.name === name &&
			row.role === listed.role &&
			row.personal === listed.personal &&
			membership?.role === listed.role
		) {
			continue;
		}
		const space: KeptHostSpace = {
			spaceId: listed.id,
			hostId: host.id,
			name,
			role: listed.role,
			personal: listed.personal,
			left: false,
		};
		changes.push({
			kind: "take",
			space,
			membership: !membership
				? { kind: "add", role: listed.role }
				: membership.role !== listed.role
					? { kind: "role", membershipId: membership.id, role: listed.role }
					: null,
		});
		kept.set(listed.id, space);
		memberships.set(listed.id, {
			id: membership?.id ?? null,
			role: listed.role,
		});
	}
	const listedIds = new Set(state.listed.map((s) => s.id));
	const gone = state.kept
		.filter(
			(row) =>
				row.hostId === host.id && !row.left && !listedIds.has(row.spaceId),
		)
		.map((row) => row.spaceId);
	if (gone.length > 0) changes.push({ kind: "leave", spaceIds: gone });
	return changes;
}
