import {
	isHiddenFromReaders,
	KNOWLEDGE_INDEX_FILE,
	KNOWLEDGE_STAGING_SUFFIX,
} from "@nightshift/flows";

export type KnowledgeFile = {
	path: string;
	size: number;
	changedAt: number;
	local?: true;
};

const MAX_PATH = 1024;

export function isKnowledgePath(path: string): boolean {
	if (path === "" || path.length > MAX_PATH) return false;
	if (path.toLowerCase() === KNOWLEDGE_INDEX_FILE.toLowerCase()) return false;
	if (/[\\\0]/.test(path)) return false;
	return path
		.split("/")
		.every(
			(part) =>
				part !== "" &&
				!part.startsWith(".") &&
				!part.endsWith(KNOWLEDGE_STAGING_SUFFIX),
		);
}

export function isReadable(path: string): boolean {
	return isKnowledgePath(path) && !isHiddenFromReaders(path);
}

export function inFolders(path: string, folders: readonly string[]): boolean {
	return folders.some(
		(folder) => path === folder || path.startsWith(`${folder}/`),
	);
}

export function cleanPath(path: string): string | null {
	const clean = path.trim().replace(/^\.\/+/, "");
	return isReadable(clean) ? clean : null;
}
