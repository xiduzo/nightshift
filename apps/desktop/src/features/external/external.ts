import { basename } from "node:path";

const EXTERNAL_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

export function externalUrl(detail: unknown): string | null {
	const url = (detail as { url?: unknown } | null)?.url;
	if (typeof url !== "string") return null;
	try {
		return EXTERNAL_PROTOCOLS.has(new URL(url).protocol) ? url : null;
	} catch {
		return null;
	}
}

export type DownloadState = "started" | "completed" | "failed";

export function downloadScript(
	state: DownloadState,
	detail: unknown,
): string | null {
	const { path, filename } = (detail ?? {}) as {
		path?: unknown;
		filename?: unknown;
	};
	const name =
		(typeof path === "string" && basename(path)) ||
		(typeof filename === "string" && filename);
	if (!name) return null;
	const id = typeof path === "string" && path ? path : name;
	const event = JSON.stringify({ state, id, name });
	return `window.dispatchEvent(new CustomEvent("nightshift:download",{detail:${event}}));`;
}
