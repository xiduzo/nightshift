import { Refusal } from "@nightshift/refusal";
import { z } from "zod";

export type KnowledgeQuestion = {
	query: string;
	answers: string[];
	markedAt: number;
	by: string | null;
};

const questionSchema = z.object({
	query: z.string().min(1).max(1000),
	answers: z.array(z.string().min(1)).min(1),
	markedAt: z.number().finite(),
	by: z.string().nullable(),
});

const fileSchema = z.looseObject({
	version: z.literal(1),
	questions: z.array(z.unknown()),
});

export function questionKey(query: string): string {
	return query.trim().replace(/\s+/g, " ").toLowerCase();
}

export function parseQuestions(text: string | null): KnowledgeQuestion[] {
	return (fileOf(text)?.questions ?? []).flatMap((item) => {
		const parsed = questionSchema.safeParse(item);
		return parsed.success ? [parsed.data] : [];
	});
}

function fileOf(text: string | null) {
	if (text === null) return null;
	try {
		return fileSchema.parse(JSON.parse(text));
	} catch {
		return null;
	}
}

export function formatQuestions(
	questions: readonly KnowledgeQuestion[],
): string {
	return write({ version: 1, questions });
}

const write = (file: object) => `${JSON.stringify(file, null, 2)}\n`;

export function markQuestion(
	text: string | null,
	mark: {
		query: string;
		answers: readonly string[];
		at: number;
		by: string | null;
	},
): string {
	const file = text === null ? { version: 1, questions: [] } : fileOf(text);
	if (file === null) {
		throw new Refusal(
			"conflict",
			"Night Shift cannot read the saved questions. Update Night Shift to change them.",
		);
	}
	const key = questionKey(mark.query);
	const others = file.questions.filter((item) => {
		const parsed = questionSchema.safeParse(item);
		return !parsed.success || questionKey(parsed.data.query) !== key;
	});
	const answers = [...new Set(mark.answers.map((path) => path.trim()))].filter(
		(path) => path !== "",
	);
	const marked: KnowledgeQuestion = {
		query: mark.query.trim(),
		answers,
		markedAt: mark.at,
		by: mark.by,
	};
	return write({
		...file,
		questions: answers.length === 0 ? others : [marked, ...others],
	});
}
