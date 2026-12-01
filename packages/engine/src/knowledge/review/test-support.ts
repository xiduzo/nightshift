import type { Database } from "@nightshift/db";
import { event } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { asDate, now as timeNow } from "@nightshift/time";
import { NIGHT_SHIFT } from "../../contract";
import { localSpaceId } from "../../testing/test-support";
import { drizzleKnowledgeUseLog } from "./adapters/out/drizzle-knowledge-use-log";
import { inMemoryReviewPorts } from "./adapters/out/in-memory-neighbours";
import { listAskedQuestions } from "./application/list-asked-questions";
import type { KnowledgeUseLog } from "./application/ports";
import { readKnowledgeUse } from "./application/read-knowledge-use";
import type {
	AskedQuestion,
	KnowledgeUseReport,
	KnowledgeUseRow,
} from "./domain/use";

export function askedQuestions(
	db: Database,
	projectId: string,
	options: { limit?: number } = {},
): Promise<AskedQuestion[]> {
	return listAskedQuestions({
		access: { openSpace: async () => {} },
		log: drizzleKnowledgeUseLog(db),
	})(NIGHT_SHIFT, {
		spaceId: "space-1",
		projectId,
		...(options.limit !== undefined ? { limit: options.limit } : {}),
	});
}

export async function knowledgeFileUse(
	db: Database,
	projectId: string,
	listed: readonly { path: string; changedAt: number }[],
	now: number = timeNow(),
): Promise<KnowledgeUseReport> {
	const read = readKnowledgeUse({
		access: { openSpace: async () => {} },
		files: { files: async () => listed.map((file) => ({ size: 0, ...file })) },
		log: drizzleKnowledgeUseLog(db),
		now: () => now,
	});
	return (await read(NIGHT_SHIFT, { spaceId: "space-1", projectId })).use;
}

export async function reviewPorts() {
	const db = await migratedDb();
	const spaceId = await localSpaceId(db);
	const log = drizzleKnowledgeUseLog(db);
	const reads: { projectId: string; limit: number; since?: number }[] = [];
	let seq = 0;
	return {
		...inMemoryReviewPorts(),
		reads,
		log: {
			async events(projectId, types, options) {
				reads.push({ projectId, ...options });
				return log.events(projectId, types, options);
			},
		} satisfies KnowledgeUseLog,
		async logUse(projectId: string, use: KnowledgeUseRow) {
			const { runId, stepId, at } = use;
			await db.insert(event).values({
				spaceId,
				runId,
				stepId,
				type: use.type,
				payload: JSON.stringify({ ...use.payload, projectId }),
				at: asDate(at),
				walkerId: "here",
				walkerSeq: ++seq,
			});
		},
	};
}
