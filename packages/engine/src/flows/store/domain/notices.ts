import { z } from "zod";

const storedNoticeSchema = z.object({
	at: z.number(),
	deviceId: z.string(),
	kind: z.string(),
	message: z.string(),
});

export type FlowNotice = {
	id: string;
	at: number;
	deviceId: string;
	kind: string;
	message: string;
};

export type NewNotice = {
	kind: "project-moved";
	message: string;
	deviceId: string;
	at: number;
};

export function readableNotices(
	stored: Iterable<[string, unknown]>,
): FlowNotice[] {
	const notices: FlowNotice[] = [];
	for (const [id, value] of stored) {
		const parsed = storedNoticeSchema.safeParse(value);
		if (parsed.success) notices.push({ id, ...parsed.data });
	}
	return notices.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}
