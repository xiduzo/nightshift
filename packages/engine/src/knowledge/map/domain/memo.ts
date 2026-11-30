import { createHash } from "node:crypto";
import type { KnowledgeMap } from "./map";

const KEPT_MAPS = 8;

export function createMapMemo() {
	const kept = new Map<string, { key: string; map: Promise<KnowledgeMap> }>();
	return (
		projectId: string,
		from: unknown,
		draw: () => Promise<KnowledgeMap>,
	): Promise<KnowledgeMap> => {
		const key = createHash("sha256").update(JSON.stringify(from)).digest("hex");
		const known = kept.get(projectId);
		const entry = known?.key === key ? known : { key, map: draw() };
		kept.delete(projectId);
		kept.set(projectId, entry);
		for (const old of kept.keys()) {
			if (kept.size <= KEPT_MAPS) break;
			kept.delete(old);
		}
		entry.map.catch(() => {
			if (kept.get(projectId) === entry) kept.delete(projectId);
		});
		return entry.map;
	};
}

export type MapMemo = ReturnType<typeof createMapMemo>;
