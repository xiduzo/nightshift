import type { PageRead } from "./page-read";

export type StepRead =
	| { kind: "refused"; reason: string }
	| { kind: "answer"; status: PageRead["status"]; body: string };

export const NOT_A_PAGE = "Give the page as url=https://…";

export const isPageAddress = (url: string) => /^https?:\/\//i.test(url);

export function mapLimit(asked: string | null): number {
	return Math.min(Math.max(Number(asked) || 100, 1), 5_000);
}

export function pageFile(
	url: string,
	read: Extract<PageRead, { status: "read" }>,
): string {
	const title = JSON.stringify(read.title.replace(/\s+/g, " ").trim());
	return `---\ntitle: ${title}\nsource: ${url}\n---\n\n${read.markdown.trim()}\n`;
}
