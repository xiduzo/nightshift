export function slugify(text: string, maxChars = 48): string {
	const slug = text
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return slug.slice(0, maxChars).replace(/-+$/, "");
}

export function itemBranchName(
	shortId: string,
	item: { id: string; title: string },
): string {
	const slug = slugify(`${item.id} ${item.title}`) || "item";
	return `nightshift/${shortId}-${slug}`;
}
