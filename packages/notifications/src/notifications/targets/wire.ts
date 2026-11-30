import { randomUUID } from "node:crypto";
import type { Database } from "@nightshift/db";
import { drizzleTargetStore } from "./adapters/out/drizzle-target-store";
import { listScreens } from "./application/list-screens";
import { listTargets } from "./application/list-targets";
import type { Sessions, TargetStore } from "./application/ports";
import { registerScreen } from "./application/register-screen";
import { registerTarget } from "./application/register-target";
import { removeScreen } from "./application/remove-screen";

export type TargetsDeps = {
	db: Database;
	sessions: Sessions;
	clock: () => number;
};

export type Targets = {
	list: ReturnType<typeof listScreens>;
	registerTarget: ReturnType<typeof registerTarget>;
	register: ReturnType<typeof registerScreen>;
	remove: ReturnType<typeof removeScreen>;
	listTargets: ReturnType<typeof listTargets>;
	findTargets: (request: {
		ids: readonly string[];
	}) => ReturnType<TargetStore["byIds"]>;
	forgetTarget: (request: { id: string }) => Promise<void>;
};

export function wireTargets(deps: TargetsDeps): Targets {
	const ports = {
		sessions: deps.sessions,
		clock: deps.clock,
		newId: () => randomUUID(),
		targetStore: drizzleTargetStore(deps.db),
	};
	const listed = listTargets(ports);
	const registered = registerTarget(ports);
	return {
		list: listScreens({ listTargets: listed }),
		registerTarget: registered,
		register: registerScreen({ registerTarget: registered }),
		remove: removeScreen(ports),
		listTargets: listed,
		findTargets: ({ ids }) => ports.targetStore.byIds(ids),
		forgetTarget: ({ id }) => ports.targetStore.forget([id]),
	};
}
