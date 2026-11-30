import { Refusal } from "@nightshift/refusal";
import { z } from "zod";

type NotTopic = {
	word: string;
	markedAt: number;
	by: string | null;
};

const notTopicSchema = z.object({
	word: z.string().min(1).max(200),
	markedAt: z.number().finite(),
	by: z.string().nullable(),
});

const fileSchema = z.looseObject({
	version: z.literal(1),
	words: z.array(z.unknown()),
});

const keyOf = (word: string) => word.trim().replace(/\s+/g, " ").toLowerCase();

export function parseNotTopics(text: string | null): NotTopic[] {
	return (fileOf(text)?.words ?? []).flatMap((item) => {
		const parsed = notTopicSchema.safeParse(item);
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

export function markNotTopic(
	text: string | null,
	mark: { word: string; notTopic: boolean; at: number; by: string | null },
): string {
	const file = text === null ? { version: 1, words: [] } : fileOf(text);
	if (file === null) {
		throw new Refusal(
			"conflict",
			"Night Shift cannot read the saved words. Update Night Shift to change them.",
		);
	}
	const key = keyOf(mark.word);
	const others = file.words.filter((item) => {
		const parsed = notTopicSchema.safeParse(item);
		return !parsed.success || keyOf(parsed.data.word) !== key;
	});
	const marked: NotTopic = {
		word: mark.word.trim().replace(/\s+/g, " "),
		markedAt: mark.at,
		by: mark.by,
	};
	const words = mark.notTopic ? [marked, ...others] : others;
	return `${JSON.stringify({ ...file, words }, null, 2)}\n`;
}
