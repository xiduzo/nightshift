export function projectPath(path: string, root?: string): string {
	const trimmed = path.trim();
	const base = root?.trim().replace(/\/+$/, "");
	if (base) {
		if (trimmed === base || trimmed === `${base}/`) return "";
		if (trimmed.startsWith(`${base}/`)) return trimmed.slice(base.length + 1);
	}
	return trimmed.replace(/^(\.\/)+/, "");
}
