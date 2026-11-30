import { randomUUID } from "node:crypto";
import { userInfo } from "node:os";
import type { Database } from "@nightshift/db";
import { drizzleLocalPersonStore } from "./adapters/out/drizzle-local-person-store";
import { drizzlePersonalSpaceStore } from "./adapters/out/drizzle-personal-space-store";
import { adoptPersonalSpace } from "./application/adopt-personal-space";
import { ensurePersonalSpace } from "./application/ensure-personal-space";
import { findLocalPerson } from "./application/find-local-person";
import { findPersonalSpaceBySlug } from "./application/find-personal-space-by-slug";
import { splitPersonalSpace } from "./application/split-personal-space";

export type PersonalDeps = {
	db: Database;
	claimHostAdmin: (request: { personId: string }) => Promise<void>;
};

export type Personal = {
	findPersonalSpace: (request: { personId: string }) => Promise<string | null>;
	findPersonalSpaceBySlug: ReturnType<typeof findPersonalSpaceBySlug>;
	ensurePersonalSpace: ReturnType<typeof ensurePersonalSpace>;
	findLocalPerson: ReturnType<typeof findLocalPerson>;
	adoptPersonalSpace: ReturnType<typeof adoptPersonalSpace>;
	splitPersonalSpace: ReturnType<typeof splitPersonalSpace>;
};

export function wirePersonal(deps: PersonalDeps): Personal {
	const ports = {
		newId: () => randomUUID(),
		accountName,
		personalSpaceStore: drizzlePersonalSpaceStore(deps.db),
		localPersonStore: drizzleLocalPersonStore(deps.db),
		claimHostAdmin: deps.claimHostAdmin,
	};
	const ensure = ensurePersonalSpace(ports);
	return {
		findPersonalSpace: ({ personId }) =>
			ports.personalSpaceStore.personalSpaceId(personId),
		findPersonalSpaceBySlug: findPersonalSpaceBySlug(ports),
		ensurePersonalSpace: ensure,
		findLocalPerson: findLocalPerson({ ...ports, ensurePersonalSpace: ensure }),
		adoptPersonalSpace: adoptPersonalSpace(ports),
		splitPersonalSpace: splitPersonalSpace(ports),
	};
}

function accountName(): string {
	try {
		return userInfo().username || "You";
	} catch {
		return "You";
	}
}
