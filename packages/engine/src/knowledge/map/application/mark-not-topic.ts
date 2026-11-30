import type { Permissions } from "@nightshift/auth";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { KnowledgeReconciler } from "../../sync";
import { markNotTopic as marked, parseNotTopics } from "../domain/not-topics";
import type { NotTopicsFile } from "./ports";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

export type MarkNotTopicPorts = {
	access: Pick<Access, "openSpace">;
	notTopics: NotTopicsFile;
	holds: Pick<KnowledgeReconciler, "startStep">;
	now: () => number;
};

export type MarkNotTopic = {
	spaceId: string;
	projectId: string;
	word: string;
	notTopic: boolean;
	by: string | null;
};

export const markNotTopic =
	(ports: MarkNotTopicPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, ...mark }: MarkNotTopic,
	): Promise<string[]> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		const hold = await ports.holds.startStep(projectId);
		try {
			const next = marked(await ports.notTopics.read(projectId), {
				...mark,
				at: ports.now(),
			});
			await ports.notTopics.write(projectId, next);
			return parseNotTopics(next).map(({ word }) => word);
		} finally {
			await hold.done();
		}
	};
