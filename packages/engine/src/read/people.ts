import { wireSpaces } from "@nightshift/auth";
import type { Database } from "@nightshift/db";

import type { RunPerson } from "./views";

export type MemberName = (personId: string) => Promise<string | null>;

export async function namesOf(
	db: Database,
	ids: readonly (string | null)[],
	member?: MemberName,
): Promise<ReadonlyMap<string, string>> {
	const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
	const names = new Map(
		await wireSpaces({ db }).members.listPersonNames({ ids: wanted }),
	);
	if (!member) return names;
	for (const id of wanted) {
		if (names.has(id)) continue;
		const name = await member(id);
		if (name) names.set(id, name);
	}
	return names;
}

export function runPerson(
	id: string | null,
	names: ReadonlyMap<string, string>,
): RunPerson | null {
	return id === null ? null : { id, name: names.get(id) ?? null };
}

export async function gitAuthorOf(
	db: Database,
	personId: string,
): Promise<{ name: string; email: string } | null> {
	const row = await wireSpaces({ db }).members.findPersonContact({
		personId,
	});
	if (!row || row.email.toLowerCase().endsWith(".invalid")) return null;
	return { name: row.name.trim() || row.email, email: row.email };
}
