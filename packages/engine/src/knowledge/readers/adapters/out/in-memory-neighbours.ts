import { parseInstant } from "@nightshift/time";
import { inMemoryAccess } from "../../../../access/adapters/out/in-memory-access";
import { inMemoryKnowledgeDocuments } from "../../../sync/adapters/out/in-memory-knowledge-documents";
import { createLookMemo } from "../../domain/link-look";
import { inMemoryReadMarks } from "./in-memory-read-marks";
import { inMemoryReaderServices } from "./in-memory-reader-services";
import { inMemorySiteFacts } from "./in-memory-site-facts";

export function testClock(at = parseInstant("2026-11-20T12:00:00Z")) {
	const clock = {
		at,
		now: () => clock.at,
	};
	return clock;
}

export function inMemoryReadersPorts() {
	const clock = testClock();
	return {
		access: inMemoryAccess(),
		documents: inMemoryKnowledgeDocuments(),
		services: inMemoryReaderServices(),
		sites: inMemorySiteFacts(),
		marks: inMemoryReadMarks(),
		memo: createLookMemo(),
		clock,
		now: clock.now,
	};
}
