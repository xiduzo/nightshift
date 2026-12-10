import {
	isDocument,
	LOCAL_ONLY_BYTES,
	loadDocumentContent,
} from "../../../../file-loaders";
import type { ContentTexts } from "../../application/ports";
import { cleanPath } from "../../domain/paths";
import {
	documentResult,
	readsWhole,
	textResult,
	tooLarge,
} from "../../domain/text";

export function fileLoadersContentTexts(): ContentTexts {
	return {
		async text(path, content, maxBytes, from, changedAt) {
			const clean = cleanPath(path);
			if (clean === null) return null;
			const bytes = Math.max(1, maxBytes);
			if (isDocument(clean)) {
				if (content.length > LOCAL_ONLY_BYTES) throw tooLarge(clean);
				return documentResult(
					clean,
					await loadDocumentContent(clean, content),
					bytes,
					from,
					changedAt,
				);
			}
			const read = Buffer.from(
				content.subarray(
					0,
					readsWhole(clean, content.length, bytes, from)
						? LOCAL_ONLY_BYTES
						: bytes,
				),
			).toString("utf8");
			return textResult(clean, read, content.length, bytes, from, changedAt);
		},
	};
}
