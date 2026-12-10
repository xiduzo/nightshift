import type { ContentTexts } from "../../application/ports";
import { cleanPath } from "../../domain/paths";
import { type ReadFrom, textResult } from "../../domain/text";

export function inMemoryContentTexts() {
	const twin = {
		asked: [] as string[],
		async text(
			path: string,
			content: Uint8Array,
			maxBytes: number,
			_from?: ReadFrom,
			changedAt?: number,
		) {
			twin.asked.push(path);
			const clean = cleanPath(path);
			if (clean === null) return null;
			const bytes = Math.max(1, maxBytes);
			const start = Buffer.from(content.subarray(0, bytes)).toString("utf8");
			return textResult(
				clean,
				start,
				content.length,
				bytes,
				undefined,
				changedAt,
			);
		},
	};
	return twin satisfies ContentTexts;
}

export type InMemoryContentTexts = ReturnType<typeof inMemoryContentTexts>;
