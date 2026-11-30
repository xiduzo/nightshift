import type { Database } from "@nightshift/db";
import { type Actor, personOf } from "@nightshift/engine";
import { personInSpace } from "../links";

export function createPrivatePaths(deps: {
	db: Database;
	registry: {
		get(deviceId: string): Promise<{ ownerId: string } | null>;
	};
	ownerId(): string | null;
}) {
	const { db, registry } = deps;
	return async function pathsFor(spaceId: string, actor: Actor) {
		const person = personOf(actor);
		const viewer =
			person !== null ? await personInSpace(db, spaceId, person) : null;
		const here = await personInSpace(db, spaceId, deps.ownerId());
		const owners = new Map<string, string | null>();
		return async <
			T extends {
				device: { id: string; thisDevice: boolean };
				worktreePath: string;
				takeOverCommand?: string | null;
			},
		>(
			summary: T,
		): Promise<T> => {
			if (viewer === null) return summary;
			const { id, thisDevice } = summary.device;
			if (!owners.has(id)) {
				owners.set(
					id,
					thisDevice ? here : ((await registry.get(id))?.ownerId ?? null),
				);
			}
			if (owners.get(id) === viewer) return summary;
			return {
				...summary,
				worktreePath: "",
				...("takeOverCommand" in summary ? { takeOverCommand: null } : {}),
			};
		};
	};
}
