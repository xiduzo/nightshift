import type { ApiOutputs, HowOften, NoteToCheck } from "@nightshift/client";

export type LearnedNotes = ApiOutputs["knowledge"]["learned"];

const count = (n: number, one: string, many: string) =>
	`${n} ${n === 1 ? one : many}`;

export function factsLine(facts: {
	files: number;
	sources: number;
	asked: number;
	answered: number;
}): string {
	if (facts.files === 0)
		return "No files yet. Tell a fact or paste a link to start.";
	const files =
		facts.sources > 0
			? `${count(facts.files, "file", "files")} from ${count(facts.sources, "source", "sources")}`
			: count(facts.files, "file", "files");
	return facts.asked > 0
		? `${files} · ${facts.answered} of ${count(facts.asked, "question", "questions")} found an answer`
		: files;
}

export type TellOutcome = {
	note: boolean;
	read: HowOften[];
	agent: number;
	started: boolean;
	gone: number;
	unread: number;
	failed: string[];
};

const EVERY: Record<Exclude<HowOften, "once">, string> = {
	day: "every day",
	week: "every week",
	month: "every month",
};

export function tellReply(outcome: TellOutcome): string {
	const parts: string[] = [];
	if (outcome.note) parts.push("Saved. Agents read it from their next run.");
	const reads = outcome.read.length;
	if (reads > 0) {
		const what = reads === 1 ? "the link" : `the ${reads} links`;
		const when = outcome.started ? "now" : "at the first check";
		const it = reads === 1 ? "it" : "them";
		const kept = outcome.read.filter((often) => often !== "once");
		const [first] = kept;
		const again =
			first === undefined
				? ""
				: kept.every((often) => often === first)
					? ` and checks ${it} for changes ${EVERY[first]}`
					: ` and checks ${it} for changes as you chose`;
		parts.push(`Night Shift reads ${what} ${when}${again}.`);
	}
	if (outcome.agent > 0) {
		parts.push(
			outcome.agent === 1
				? `An agent fetches it ${outcome.started ? "now" : "at the first check"}.`
				: `An agent fetches ${outcome.agent} links ${outcome.started ? "now" : "at the first check"}.`,
		);
		parts.push("What it saves shows in Files, under Look inside.");
	}
	if (outcome.gone > 0) {
		parts.push(
			outcome.gone === 1
				? "One link does not load. Check the address and tell it again."
				: `${outcome.gone} links do not load. Check the addresses and tell them again.`,
		);
	}
	if (outcome.unread > 0) {
		parts.push(
			outcome.unread === 1
				? "Night Shift cannot read one link, so it stays out."
				: `Night Shift cannot read ${outcome.unread} links, so they stay out.`,
		);
	}
	for (const problem of outcome.failed) parts.push(problem);
	return parts.length > 0 ? parts.join(" ") : "Nothing to save.";
}

export function waitLine(
	note: Pick<NoteToCheck, "waits" | "ask">,
): string | null {
	switch (note.waits) {
		case null:
		case "retires":
			return null;
		case "outside-text":
			return "The run read text from outside the project, such as a web page. So Night Shift asks you first.";
		case "told-note":
			return note.ask.kind === "retires"
				? "You told this note. Only you retire it."
				: "This changes a note that you told. Only you change such a note.";
		case "project-scope":
			return "This note is for the whole project. Every flow gets it, so Night Shift asks you first.";
		case "mode-changed":
			return "This note was on trial when you changed how Night Shift learns.";
	}
}

export type LearnedLine = {
	kind: "learned" | "proved" | "restored" | "retired" | "same";
	text: string;
};

export function learnedLines(
	learned: Pick<LearnedNotes, "learned" | "proved" | "restored"> & {
		retired: readonly { reason: string | null }[];
	},
): LearnedLine[] {
	const lines: LearnedLine[] = [];
	const notes = (n: number) => count(n, "note", "notes");
	if (learned.learned > 0) {
		lines.push({
			kind: "learned",
			text: `Night Shift learned ${notes(learned.learned)}. It tries ${learned.learned === 1 ? "it" : "them"} in the next runs.`,
		});
	}
	if (learned.proved > 0) {
		lines.push({
			kind: "proved",
			text:
				learned.proved === 1
					? "1 note proved itself in its trial. Agents keep it."
					: `${learned.proved} notes proved themselves in their trial. Agents keep them.`,
		});
	}
	if (learned.restored > 0) {
		lines.push({
			kind: "restored",
			text: `Night Shift restored ${notes(learned.restored)}. A rule retired ${learned.restored === 1 ? "it" : "them"} too early.`,
		});
	}
	const same = learned.retired.filter(saysTheSame).length;
	const retired = learned.retired.length - same;
	if (retired > 0) {
		lines.push({
			kind: "retired",
			text: `Night Shift retired ${notes(retired)}. Agents no longer get ${retired === 1 ? "it" : "them"}.`,
		});
	}
	if (same > 0) {
		lines.push({
			kind: "same",
			text:
				same === 1
					? "Night Shift retired 1 note that says the same as another note."
					: `Night Shift retired ${same} notes that say the same as another note.`,
		});
	}
	return lines;
}

export function saysTheSame(note: { reason: string | null }): boolean {
	return note.reason === "same-note";
}
