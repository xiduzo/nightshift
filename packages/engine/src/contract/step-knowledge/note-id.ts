import { createHash } from "node:crypto";

/**
 * A kept note's id: the start of the SHA-256 of its words, in lower case
 * with single spaces (ADR 46). The same note in two files, or with other
 * spacing, is one note. An edit of its words makes another. The event of
 * the notes a session got names a note by it (`KnowledgeNotesGiven`), and
 * so does a note that proposes to replace or retire a kept note (ADR 48).
 */
export function noteId(text: string): string {
	const words = text.replace(/\s+/g, " ").trim().toLowerCase();
	return createHash("sha256").update(words).digest("hex").slice(0, 16);
}
