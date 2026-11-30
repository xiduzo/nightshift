import type { SpaceEngine } from "@nightshift/engine";
import { servedFile } from "./served-file";

export function artifactNotFound(): Response {
	return Response.json({ message: "Artifact not found." }, { status: 404 });
}

export async function artifactFileResponse(
	space: Pick<SpaceEngine, "artifactFile">,
	request: Request,
	runId: string,
	artifactId: string,
): Promise<Response> {
	let found: Awaited<ReturnType<SpaceEngine["artifactFile"]>>;
	try {
		found = await space.artifactFile(runId, artifactId);
	} catch {
		found = null;
	}
	const file = found ? Bun.file(found.path) : null;
	if (!found || !file || !(await file.exists())) {
		return artifactNotFound();
	}
	const { artifact } = found;
	return servedFile(request, file, {
		name: artifact.name,
		mediaType: artifact.mediaType,
		cache: "private, max-age=31536000, immutable",
	});
}
