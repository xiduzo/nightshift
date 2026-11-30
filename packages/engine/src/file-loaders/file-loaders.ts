import { readFile, stat } from "node:fs/promises";
import { extname } from "node:path";
import { BaseDocumentLoader } from "@langchain/core/document_loaders/base";
import { Document } from "@langchain/core/documents";

export const LOCAL_ONLY_BYTES = 10 * 1024 * 1024;

const DOCUMENT_FILES = new Set([".pdf", ".docx"]);

export const isDocument = (path: string) =>
	DOCUMENT_FILES.has(extname(path).toLowerCase());

export type DocumentMetadata = {
	source: string;
	title?: string;
	loc?: { pageNumber: number };
	pdf?: { totalPages: number; info?: unknown };
};

type ParseTurn = "read" | "background";

const waiting: Record<ParseTurn, (() => void)[]> = { read: [], background: [] };
let parsing = false;

function nextParse(): void {
	const next = waiting.read.shift() ?? waiting.background.shift();
	parsing = next !== undefined;
	next?.();
}

function oneAtATime<T>(turn: ParseTurn, work: () => Promise<T>): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const start = () => {
			work().then(resolve, reject).finally(nextParse);
		};
		if (parsing) {
			waiting[turn].push(start);
		} else {
			parsing = true;
			start();
		}
	});
}

const tidy = (text: string) =>
	text
		.replace(/\r\n?/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();

const MADE_UP_TITLE =
	/^(untitled|microsoft \w+ - .*|.*\.(docx?|pdf|tex|dvi|txt|rtf|pptx?|xlsx?|odt|pages|indd))$/i;

function pdfTitle(info: unknown): string | undefined {
	const title =
		info && typeof info === "object" && "Title" in info
			? (info as { Title?: unknown }).Title
			: undefined;
	if (typeof title !== "string") return undefined;
	const clean = title.replace(/\s+/g, " ").trim();
	return clean === "" || clean.length > 200 || MADE_UP_TITLE.test(clean)
		? undefined
		: clean;
}

function pageText(items: readonly object[]): string {
	let lastY: unknown;
	let text = "";
	for (const item of items) {
		if (!("str" in item) || !("transform" in item)) continue;
		const y = (item.transform as unknown[])[5];
		text += lastY === y || !lastY ? item.str : `\n${item.str}`;
		lastY = y;
	}
	return text;
}

class PdfLoader extends BaseDocumentLoader {
	constructor(
		private readonly content: Uint8Array,
		private readonly source: string,
	) {
		super();
	}

	async load(): Promise<Document<DocumentMetadata>[]> {
		const { getResolvedPDFJS } = await import("unpdf");
		const { getDocument } = await getResolvedPDFJS();
		const task = getDocument({
			data: this.content,
			useWorkerFetch: false,
			useSystemFonts: true,
			verbosity: 0,
		});
		try {
			const pdf = await task.promise;
			const info = (await pdf.getMetadata().catch(() => null))?.info;
			const title = pdfTitle(info);
			const pages: Document<DocumentMetadata>[] = [];
			for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
				const page = await pdf.getPage(pageNumber);
				const { items } = await page.getTextContent();
				if (items.length === 0) continue;
				pages.push(
					new Document<DocumentMetadata>({
						pageContent: pageText(items),
						metadata: {
							source: this.source,
							...(title ? { title } : {}),
							pdf: { info, totalPages: pdf.numPages },
							loc: { pageNumber },
						},
					}),
				);
			}
			return pages;
		} finally {
			await task.destroy().catch(() => {});
		}
	}
}

class DocxLoader extends BaseDocumentLoader {
	constructor(
		private readonly content: Uint8Array,
		private readonly source: string,
	) {
		super();
	}

	async load(): Promise<Document<DocumentMetadata>[]> {
		const { extractRawText } = await import("mammoth");
		const { value } = await extractRawText({
			buffer: Buffer.from(this.content),
		});
		return value
			? [
					new Document<DocumentMetadata>({
						pageContent: value,
						metadata: { source: this.source },
					}),
				]
			: [];
	}
}

const PARSED_FILES = 16;

const parsed = new Map<
	string,
	{ size: number; mtimeMs: number; docs: Document<DocumentMetadata>[] }
>();

const copies = (docs: Document<DocumentMetadata>[]) =>
	docs.map(
		(doc) =>
			new Document<DocumentMetadata>({
				pageContent: doc.pageContent,
				metadata: { ...doc.metadata },
			}),
	);

async function parse(
	kind: string,
	content: Uint8Array,
	source: string,
): Promise<Document<DocumentMetadata>[]> {
	const loader =
		kind === ".pdf"
			? new PdfLoader(content.slice(), source)
			: new DocxLoader(content, source);
	return (await loader.load()).flatMap((doc) => {
		const pageContent = tidy(doc.pageContent);
		if (pageContent === "") return [];
		doc.pageContent = pageContent;
		return [doc];
	});
}

export function loadDocument(
	abs: string,
	turn: ParseTurn = "background",
): Promise<Document<DocumentMetadata>[] | null> {
	const kind = extname(abs).toLowerCase();
	if (!DOCUMENT_FILES.has(kind)) return Promise.resolve(null);
	return oneAtATime(turn, async () => {
		try {
			const info = await stat(abs);
			if (!info.isFile() || info.size > LOCAL_ONLY_BYTES) return null;
			const kept = parsed.get(abs);
			if (kept?.size === info.size && kept.mtimeMs === info.mtimeMs) {
				parsed.delete(abs);
				parsed.set(abs, kept);
				return copies(kept.docs);
			}
			const docs = await parse(kind, new Uint8Array(await readFile(abs)), abs);
			parsed.delete(abs);
			parsed.set(abs, { size: info.size, mtimeMs: info.mtimeMs, docs });
			for (const old of parsed.keys()) {
				if (parsed.size <= PARSED_FILES) break;
				parsed.delete(old);
			}
			return copies(docs);
		} catch {
			return null;
		}
	});
}

export function loadDocumentContent(
	path: string,
	content: Uint8Array,
): Promise<Document<DocumentMetadata>[] | null> {
	const kind = extname(path).toLowerCase();
	if (!DOCUMENT_FILES.has(kind) || content.length > LOCAL_ONLY_BYTES) {
		return Promise.resolve(null);
	}
	return oneAtATime("read", () => parse(kind, content, path).catch(() => null));
}

export const textOf = (docs: Document[]) =>
	tidy(docs.map((doc) => doc.pageContent).join("\n\n"));
