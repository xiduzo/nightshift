import {
	type ContextItem,
	deadlineWhen,
	type GateLink,
	type OpenGate,
	waitedText,
} from "@nightshift/client";

export type QuestionSection = {
	label: string;
	kind: "text" | "code";
	language?: string;
	value: string;
};

const GLANCE_MAX = 60;

export function questionSections(context: readonly ContextItem[]): {
	body: string[];
	glance: { label: string; value: string }[];
	sections: QuestionSection[];
} {
	const body: string[] = [];
	const glance: { label: string; value: string }[] = [];
	const sections: QuestionSection[] = [];
	for (const item of context) {
		if (item.kind === "code") {
			sections.push({
				label: item.label ?? "Code",
				kind: "code",
				language: item.language,
				value: item.value,
			});
		} else if (item.label === null) {
			body.push(item.value);
		} else if (item.value.length <= GLANCE_MAX && !item.value.includes("\n")) {
			glance.push({ label: item.label, value: item.value });
		} else {
			sections.push({ label: item.label, kind: "text", value: item.value });
		}
	}
	return { body, glance, sections };
}

export function stepsHint(
	count: number,
	took: string | null,
	cost: string | null,
): string {
	return [count === 1 ? "1 step" : `${count} steps`, took, cost]
		.filter((part): part is string => part !== null && part !== "")
		.join(" · ");
}

export const LINK_WORD: Record<GateLink["kind"], string> = {
	pull: "Pull request",
	issue: "Issue",
	ticket: "Ticket",
	web: "Web page",
};

export function openLinkText(link: Pick<GateLink, "url" | "kind">): string {
	if (link.kind === "pull" || link.kind === "issue") return "Open on GitHub";
	return "Open in the browser";
}

const BLOCK_LINE = /^\s{0,3}([-*+]\s|\d+[.)]\s|#{1,6}\s|>|```|~~~|\|)/m;

export function isInlineMarkdown(text: string): boolean {
	return !BLOCK_LINE.test(text);
}

const SOON_MS = 60 * 60_000;

export function urgentText(
	gate: Pick<OpenGate, "deadline"> &
		Partial<Pick<OpenGate, "urgency" | "form">>,
	now: number,
): { title: string; description: string } | null {
	const { deadline } = gate;
	if (deadline) {
		const left = deadline.at - now;
		const { time, day } = deadlineWhen(deadline.at, now);
		const title =
			left <= 0
				? "Answer now"
				: left < SOON_MS
					? `Answer in ${waitedText(left)}`
					: `Answer by ${time}${day}`;
		const takes = gate.form
			? gate.form.default === undefined
				? "the step fails"
				: "Night Shift takes the default"
			: `Night Shift picks ${deadline.choose}`;
		return { title, description: `If you do not, ${takes}.` };
	}
	if (gate.urgency === "now") {
		return {
			title: "This needs you now",
			description: "The run waits until you answer.",
		};
	}
	return null;
}
