import type { Permissions } from "@nightshift/auth";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import { isReadable } from "../../files";
import type { KnowledgeReconciler } from "../../sync";
import {
	type KnowledgeQuestion,
	markQuestion as marked,
	parseQuestions,
} from "../domain/questions";
import type { QuestionSetFile } from "./ports";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

export type MarkQuestionPorts = {
	access: Pick<Access, "openSpace">;
	questions: QuestionSetFile;
	holds: Pick<KnowledgeReconciler, "startStep">;
	now: () => number;
};

export type MarkQuestion = {
	spaceId: string;
	projectId: string;
	query: string;
	answers: readonly string[];
	by: string | null;
};

export const markQuestion =
	(ports: MarkQuestionPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, ...mark }: MarkQuestion,
	): Promise<KnowledgeQuestion[]> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		const hold = await ports.holds.startStep(projectId);
		try {
			const next = marked(await ports.questions.read(projectId), {
				...mark,
				answers: mark.answers.filter(isReadable),
				at: ports.now(),
			});
			await ports.questions.write(projectId, next);
			return parseQuestions(next);
		} finally {
			await hold.done();
		}
	};
