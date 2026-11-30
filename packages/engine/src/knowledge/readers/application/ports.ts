import type { KeptRead, Looked, PageRead, ReadMark } from "../domain/page-read";
import type { Robots } from "../domain/site";

export type PageReader = {
	kind: "nightshift" | "jina" | "firecrawl";
	read(
		url: string,
		options: { before?: ReadMark; signal?: AbortSignal },
	): Promise<PageRead>;
	map?(
		start: string,
		options: { limit: number; signal?: AbortSignal },
	): Promise<string[]>;
};

export type ReaderServices = {
	local: PageReader;
	look(
		url: string,
		options: { before?: ReadMark; signal?: AbortSignal; timeoutMs?: number },
	): Promise<Looked>;
	service(
		kind: "jina" | "firecrawl",
		options: { address: string; key?: string },
	): PageReader;
};

export type SiteFacts = {
	robots(origin: string, signal: AbortSignal): Promise<Robots>;
	sitemapPages(
		origin: string,
		robots: Robots,
		signal: AbortSignal,
	): Promise<string[]>;
};

export type ReadMarks = {
	get(projectId: string, reader: string, url: string): Promise<KeptRead | null>;
	set(
		projectId: string,
		reader: string,
		url: string,
		kept: { mark: ReadMark; links: readonly string[] },
	): Promise<void>;
	flush(): Promise<void>;
};
