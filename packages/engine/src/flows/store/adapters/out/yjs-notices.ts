import { randomUUID } from "node:crypto";
import type { FlowDocument } from "../../../../documents";
import {
	type FlowNotice,
	type NewNotice,
	readableNotices,
} from "../../domain/notices";
import { mapsOf } from "./yjs-flow-encoding";

export function flowNotices(document: FlowDocument): FlowNotice[] {
	return readableNotices(mapsOf(document).notices.entries());
}

export function marked(document: FlowDocument, marker: string): boolean {
	return mapsOf(document).meta.has(marker);
}

export async function noteOnce(
	document: FlowDocument,
	marker: string,
	notice: NewNotice,
): Promise<void> {
	if (marked(document, marker)) return;
	const maps = mapsOf(document);
	await document.current.change(() => {
		maps.notices.set(randomUUID(), { ...notice });
		maps.meta.set(marker, notice.at);
	});
}

export async function dismissNotice(
	document: FlowDocument,
	id: string,
): Promise<void> {
	const maps = mapsOf(document);
	if (!maps.notices.has(id)) return;
	await document.current.change(() => maps.notices.delete(id));
}
