import type { RowBatch } from "../domain/personal-space";

export type PersonalSpaceStore = {
	personalSpaceId(personId: string): Promise<string | null>;
	spaceIdBySlug(slug: string): Promise<string | null>;
	exists(spaceId: string): Promise<boolean>;
	membershipId(spaceId: string, personId: string): Promise<string | null>;
	create(space: {
		id: string;
		name: string;
		slug: string;
		personId: string;
		membershipId: string;
	}): Promise<void>;
	adoptRows(change: {
		personId: string;
		from: string;
		to: string;
		name: string;
		membershipId: string | null;
		newMembershipId: string;
	}): RowBatch;
	splitRows(change: {
		personId: string;
		from: string;
		to: string;
		name: string;
		slug: string;
		membershipId: string;
		fromName: string;
	}): RowBatch;
};

export type LocalPersonStore = {
	find(personId: string): Promise<{ id: string; name: string } | null>;
	findByEmail(email: string): Promise<{ id: string; name: string } | null>;
	add(person: {
		id: string;
		name: string;
		email: string;
		role: string;
	}): Promise<void>;
	rename(personId: string, name: string): Promise<void>;
};
