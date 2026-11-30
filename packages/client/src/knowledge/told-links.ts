import {
	type KnowledgeSource,
	timeAndDaysToCron,
	WEB_MAX_PAGES,
} from "@nightshift/flows";

import type { ApiOutputs } from "../api";

export type LinkLook = ApiOutputs["knowledge"]["look"][number];

export type HowOften = "day" | "week" | "month" | "once";

export type HowMuch = "page" | "first" | "all";

export const FOLDER_DEFAULT_PAGES = 100;

const READ_AT = "06:00";
const MONDAY = 1;

const LINK = /https?:\/\/[^\s<>"')\]]+/g;

export function linksIn(text: string): string[] {
	const found = (text.match(LINK) ?? []).map((link) =>
		link.replace(/[.,;:!?]+$/, ""),
	);
	return [...new Set(found)];
}

export function toldNote(text: string): string | null {
	const words = text.replace(LINK, " ").replace(/\s+/g, " ").trim();
	return words === "" ? null : text.trim();
}

export type MuchChoice = { much: HowMuch; pages: number };

export type LinkPlan =
	| {
			action: "read";
			much: { choices: MuchChoice[]; initial: HowMuch } | null;
			often: HowOften;
	  }
	| { action: "agent"; transcript: boolean; often: HowOften }
	| { action: "none" };

export function linkPlan(look: LinkLook): LinkPlan {
	switch (look.kind) {
		case "page":
		case "section": {
			const section = look.section;
			if (!section || section.pages <= 1) {
				return { action: "read", much: null, often: "week" };
			}
			const all = Math.min(section.pages, WEB_MAX_PAGES);
			const choices: MuchChoice[] =
				section.pages > FOLDER_DEFAULT_PAGES
					? [
							{ much: "page", pages: 1 },
							{ much: "first", pages: FOLDER_DEFAULT_PAGES },
							{ much: "all", pages: all },
						]
					: [
							{ much: "page", pages: 1 },
							{ much: "all", pages: all },
						];
			const starts = look.kind === "section" || section.starts;
			const initial: HowMuch = !starts
				? "page"
				: section.pages > FOLDER_DEFAULT_PAGES
					? "first"
					: "all";
			return { action: "read", much: { choices, initial }, often: "week" };
		}
		case "feed":
			return { action: "read", much: null, often: "day" };
		case "file":
			return { action: "read", much: null, often: "week" };
		case "media":
			return { action: "agent", transcript: true, often: "once" };
		case "signin":
		case "needs-browser":
		case "blocked":
		case "failed":
			return { action: "agent", transcript: false, often: "week" };
		case "gone":
			return { action: "none" };
	}
}

export function oftenCron(often: HowOften): string | null {
	switch (often) {
		case "day":
			return timeAndDaysToCron({ time: READ_AT, days: [0, 1, 2, 3, 4, 5, 6] });
		case "week":
			return timeAndDaysToCron({ time: READ_AT, days: [MONDAY] });
		case "month":
			return "0 6 1 * *";
		case "once":
			return null;
	}
}

export type ToldSource = {
	source: KnowledgeSource;
	keepUpToDate?: { cron: string };
};

function withOften(source: KnowledgeSource, often: HowOften): ToldSource {
	const cron = oftenCron(often);
	return cron === null ? { source } : { source, keepUpToDate: { cron } };
}

export function readSource(
	look: LinkLook,
	choice: { much: HowMuch; often: HowOften },
): ToldSource {
	const plan = linkPlan(look);
	const pick =
		plan.action === "read"
			? plan.much?.choices.find((one) => one.much === choice.much)
			: undefined;
	const inputs: Record<string, string> =
		pick && pick.much !== "page" && look.section
			? {
					urls: look.url,
					follow: "true",
					scope: look.section.folder,
					limit: String(pick.pages),
				}
			: { urls: look.url };
	return withOften({ kit: "kit:knowledge/web", inputs }, choice.often);
}

export function agentSource(
	what:
		| { text: string }
		| { question: string }
		| { link: string; transcript: boolean },
	often: HowOften,
): ToldSource {
	const described =
		"text" in what
			? what.text.trim()
			: "question" in what
				? `What answers this question: ${what.question.trim()}`
				: what.transcript
					? `The transcript of the video or audio at ${what.link}`
					: `The page at ${what.link}`;
	return withOften(
		{ kit: "kit:knowledge/agent", inputs: { what: described } },
		often,
	);
}
