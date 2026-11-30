import { createHash } from "node:crypto";

export function noteId(text: string): string {
	const words = text.replace(/\s+/g, " ").trim().toLowerCase();
	return createHash("sha256").update(words).digest("hex").slice(0, 16);
}
