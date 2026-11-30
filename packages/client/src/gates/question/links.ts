export type GateLink = {
	url: string;
	label: string;
	short: string;
	where: string;
	kind: "pull" | "issue" | "ticket" | "web";
};

const URL_PATTERN = /https?:\/\/[^\s<>()"'`\]]+/g;
const LINK_LINE = /^\s*(?:[-*]\s*)?(?:([^\n:]{1,48}):\s*)?(https?:\/\/\S+)\s*$/;
const TICKET_PATH = /\/browse\/([A-Z][A-Z0-9]+-\d+)/;

function trimUrl(raw: string): string {
	return raw.replace(/[.,;:!?)]+$/, "");
}

export function describeLink(url: string, label: string | null): GateLink {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return { url, label: label ?? url, short: url, where: "", kind: "web" };
	}
	const host = parsed.hostname.replace(/^www\./, "");
	const parts = parsed.pathname.split("/").filter(Boolean);

	const [owner, repo, type, number] = parts;
	if (host === "github.com" && (type === "pull" || type === "issues")) {
		const kind = type === "pull" ? "pull" : "issue";
		return {
			url,
			label: label ?? (kind === "pull" ? "Pull request" : "Issue"),
			short: `#${number}`,
			where: `${owner}/${repo}`,
			kind,
		};
	}
	const ticket = TICKET_PATH.exec(parsed.pathname)?.[1];
	if (ticket) {
		return {
			url,
			label: label ?? "Ticket",
			short: ticket,
			where: host,
			kind: "ticket",
		};
	}
	return {
		url,
		label: label ?? (parts.at(-1) || host),
		short: host,
		where: host,
		kind: "web",
	};
}

const LABEL_ABOVE = /^\s*[^\n:]{1,48}:\s*$/;

function dropLabelAbove(kept: string[]): void {
	let index = kept.length - 1;
	while (index >= 0 && kept[index]?.trim() === "") index--;
	if (index >= 0 && LABEL_ABOVE.test(kept[index] ?? "")) kept.splice(index, 1);
}

export function extractGateLinks(question: string): {
	links: GateLink[];
	question: string;
} {
	const links = new Map<string, GateLink>();
	const kept: string[] = [];
	let fenced = false;
	for (const line of question.split("\n")) {
		if (line.trimStart().startsWith("```")) fenced = !fenced;
		if (fenced || line.trimStart().startsWith("```")) {
			kept.push(line);
			continue;
		}
		const only = LINK_LINE.exec(line);
		if (only?.[2]) {
			const url = trimUrl(only[2]);
			if (!links.has(url)) links.set(url, describeLink(url, only[1] ?? null));
			dropLabelAbove(kept);
			continue;
		}
		for (const match of line.matchAll(URL_PATTERN)) {
			const url = trimUrl(match[0]);
			if (!links.has(url)) links.set(url, describeLink(url, null));
		}
		kept.push(line);
	}
	return {
		links: [...links.values()],
		question: kept.join("\n").replace(/\n{3,}/g, "\n\n"),
	};
}
