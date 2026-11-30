import type { RunFiles } from "@/shared/api";

export function runFilePath(
	runId: string,
	path: string,
	download = false,
): string {
	const parts = path.split("/").map(encodeURIComponent).join("/");
	const at = `/api/runs/${encodeURIComponent(runId)}/files/${parts}`;
	return download ? `${at}?download` : at;
}

export function showsRunFiles(files: RunFiles | undefined): files is RunFiles {
	return files !== undefined && (files.files.length > 0 || !files.here);
}
