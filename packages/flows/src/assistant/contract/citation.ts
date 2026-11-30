const PREFIX = "#step-";

export function stepCitation(label: string, stepId: string): string {
	return `[${label.replace(/[[\]]/g, "")}](${PREFIX}${stepId})`;
}

export function citedStepId(href: string | undefined): string | undefined {
	if (!href?.startsWith(PREFIX)) return undefined;
	const id = href.slice(PREFIX.length).trim();
	return /^[\w-]+$/.test(id) ? id : undefined;
}
