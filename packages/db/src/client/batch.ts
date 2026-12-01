import type { BatchItem } from "drizzle-orm/batch";
import type { Database } from "./client";

export async function runBatch(
	db: Database,
	statements: readonly BatchItem<"sqlite">[],
): Promise<void> {
	const [first, ...rest] = statements;
	if (first) await db.batch([first, ...rest]);
}
