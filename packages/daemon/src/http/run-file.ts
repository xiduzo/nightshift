import type { SpaceEngine } from "@nightshift/engine";
import { servedFile } from "./served-file";

export function runFileNotFound(): Response {
	return Response.json({ message: "File not found." }, { status: 404 });
}

function runFilePath(url: string): string | null {
	const parts = new URL(url).pathname.split("/").slice(5);
	try {
		return parts.map(decodeURIComponent).join("/");
	} catch {
		return null;
	}
}

export async function runFileResponse(
	space: Pick<SpaceEngine, "runFile">,
	request: Request,
	runId: string,
): Promise<Response> {
	const path = runFilePath(request.url);
	let found: Awaited<ReturnType<SpaceEngine["runFile"]>> = null;
	try {
		found = path === null ? null : await space.runFile(runId, path);
	} catch {
		found = null;
	}
	const file = found ? Bun.file(found.path) : null;
	if (!found || !file || !(await file.exists())) return runFileNotFound();
	return servedFile(request, file, {
		name: found.file.path.split("/").at(-1) ?? found.file.path,
		mediaType: file.type,
		cache: "private, no-cache",
	});
}
