export function linkTarget(href: string): "browser" | "system" | null {
	const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(href.trim())?.[1];
	if (!scheme) return null;
	const lower = scheme.toLowerCase();
	if (lower === "http" || lower === "https") return "browser";
	if (lower === "javascript" || lower === "data" || lower === "file") {
		return null;
	}
	return "system";
}

export function diffLineTone(line: string): "added" | "removed" | null {
	if (line.startsWith("+++") || line.startsWith("---")) return null;
	if (line.startsWith("+")) return "added";
	if (line.startsWith("-")) return "removed";
	return null;
}

export function listMarker(
	ordered: boolean,
	start: number | undefined,
	index: number,
): string {
	return ordered ? `${(start ?? 1) + index}.` : "•";
}
