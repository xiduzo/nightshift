import type { FileTexts } from "../../application/ports";
import type { SectionPage } from "../../domain/sections";

export function inMemoryFileTexts() {
	const texts = new Map<string, string>();
	const documents = new Map<string, SectionPage[]>();
	const key = (dir: string, path: string) => `${dir}\0${path}`;
	const twin = {
		read: [] as string[],
		put(dir: string, path: string, text: string) {
			texts.set(key(dir, path), text);
		},
		putPages(dir: string, path: string, pages: SectionPage[]) {
			documents.set(key(dir, path), pages);
		},
		isDocument: (path: string) => /\.(pdf|docx)$/i.test(path),
		async start(dir: string, path: string, maxBytes: number) {
			twin.read.push(path);
			const text = texts.get(key(dir, path));
			return text === undefined
				? null
				: Buffer.from(text).subarray(0, maxBytes).toString("utf8");
		},
		async pages(dir: string, path: string) {
			twin.read.push(path);
			return documents.get(key(dir, path)) ?? null;
		},
	};
	return twin satisfies FileTexts;
}

export type InMemoryFileTexts = ReturnType<typeof inMemoryFileTexts>;
