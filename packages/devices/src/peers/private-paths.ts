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
		const owners = new Map<string, Promise<string | null>>();
		const ownerOf = (device: { id: string; thisDevice: boolean }) => {
			const known = owners.get(device.id);
			if (known) return known;
			const owner = device.thisDevice
				? Promise.resolve(here)
				: registry.get(device.id).then((found) => found?.ownerId ?? null);
			owners.set(device.id, owner);
			return owner;
		};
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
			if ((await ownerOf(summary.device)) === viewer) return summary;
			return {
				...summary,
				worktreePath: "",
				...("takeOverCommand" in summary ? { takeOverCommand: null } : {}),
			};
		};
	};
}
