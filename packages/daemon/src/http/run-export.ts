import { createReadStream } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import type { Database } from "@nightshift/db";
import { run } from "@nightshift/db/schema";
import { exportRun, type RunBundleSummary } from "@nightshift/engine";
import type { ConnectionStore } from "@nightshift/engine/settings";
import { and, eq } from "drizzle-orm";

const gzipAsync = promisify(gzip);

export async function runExportResponse(
	deps: {
		db: Database;
		dataDir: string;
		connections: Pick<ConnectionStore, "exportValues">;
		tmpDir?: string;
	},
	runId: string,
	spaceId: string,
	encoding: { gzip: boolean } = { gzip: false },
): Promise<Response> {
	const dir = await mkdtemp(
		join(deps.tmpDir ?? tmpdir(), "nightshift-export-"),
	);
	const remove = () => rm(dir, { recursive: true, force: true });
	try {
		const [found] = await deps.db
			.select({ projectId: run.projectId })
			.from(run)
			.where(and(eq(run.id, runId), eq(run.spaceId, spaceId)));
		const summary = await exportRun({
			db: deps.db,
			dataDir: deps.dataDir,
			runId,
			spaceId,
			path: join(dir, "run.nightshift.sqlite"),
			redact: found
				? await deps.connections.exportValues({
						spaceId,
						projectId: found.projectId,
					})
				: [],
		});
		if (!summary) {
			await remove();
			return Response.json(
				{ message: `Run not found: ${runId}` },
				{ status: 404 },
			);
		}
		const headers = {
			"Content-Type": "application/vnd.sqlite3",
			"Content-Disposition": `attachment; filename="${bundleFileName(summary)}"`,
			Vary: "Accept-Encoding",
		};
		if (encoding.gzip) {
			const zipped = await gzipAsync(await readFile(summary.path));
			await remove();
			return new Response(new Uint8Array(zipped), {
				headers: {
					...headers,
					"Content-Encoding": "gzip",
					"Content-Length": String(zipped.byteLength),
				},
			});
		}
		const { size } = await stat(summary.path);
		const file = createReadStream(summary.path);
		file.once("close", () => void remove());
		return new Response(Readable.toWeb(file) as unknown as ReadableStream, {
			headers: { ...headers, "Content-Length": String(size) },
		});
	} catch (error) {
		await remove();
		throw error;
	}
}

export function bundleFileName(
	run: Pick<RunBundleSummary, "runId" | "title" | "flowName">,
): string {
	const slug =
		(run.flowName ?? run.title)
			.normalize("NFKD")
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.slice(0, 48)
			.replace(/^-+|-+$/g, "") || "run";
	return `${slug}-${run.runId.slice(0, 8)}.nightshift.sqlite`;
}
