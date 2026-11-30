export function spaceSlug(name: string, suffix: string): string {
	const base =
		name
			.normalize("NFKD")
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "")
			.slice(0, 40) || "space";
	return `${base}-${suffix}`;
}
