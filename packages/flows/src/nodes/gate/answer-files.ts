import { z } from "zod";

export interface AnswerFile {
	name: string;
	mediaType: string;
	content: string;
}

export const MAX_ANSWER_FILES = 10;
export const MAX_ANSWER_FILES_BYTES = 10 * 1024 * 1024;

export function base64Bytes(content: string): number {
	const padding = content.endsWith("==") ? 2 : content.endsWith("=") ? 1 : 0;
	return Math.floor((content.length * 3) / 4) - padding;
}

export function answerFilesProblem(
	files: readonly Pick<AnswerFile, "content">[],
): string | null {
	if (files.length > MAX_ANSWER_FILES) {
		return `Add at most ${MAX_ANSWER_FILES} files.`;
	}
	const bytes = files.reduce((sum, file) => sum + base64Bytes(file.content), 0);
	if (bytes > MAX_ANSWER_FILES_BYTES) {
		return `The files are larger than ${MAX_ANSWER_FILES_BYTES / 1024 / 1024} MB together. Add smaller files.`;
	}
	return null;
}

export const answerFilesSchema: z.ZodType<AnswerFile[]> = z
	.array(
		z.object({
			name: z
				.string()
				.min(1)
				.max(200)
				.refine(
					(name) => !/[/\\]/.test(name) && name !== "." && name !== "..",
					{
						message: "A file name has no folder.",
					},
				),
			mediaType: z.string().max(200),
			content: z.base64(),
		}),
	)
	.superRefine((files, ctx) => {
		const problem = answerFilesProblem(files);
		if (problem !== null) ctx.addIssue({ code: "custom", message: problem });
	});
