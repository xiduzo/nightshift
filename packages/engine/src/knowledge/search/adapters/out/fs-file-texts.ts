import { join } from "node:path";
import { isDocument, loadDocument, readStart } from "../../../../file-loaders";
import type { FileTexts } from "../../application/ports";

export function fsFileTexts(): FileTexts {
	const abs = (dir: string, path: string) => join(dir, ...path.split("/"));
	return {
		isDocument,
		async start(dir, path, maxBytes) {
			return (await readStart(abs(dir, path), maxBytes))?.text ?? null;
		},
		pages: (dir, path) => loadDocument(abs(dir, path)),
	};
}
