import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { entryUnder, folderPathParts } from "../run-folders";
import type { ReadFileInput, ReadFileResult } from "./types";

export async function readFolderFile(
	input: Omit<ReadFileInput, "signal">,
): Promise<ReadFileResult> {
	const parts = folderPathParts(input.path);
	if (parts === null) return { kind: "outside" };
	const entry = await entryUnder(input.cwd, parts);
	if (entry.kind === "link") return { kind: "outside" };
	if (entry.kind !== "file") return { kind: "missing" };
	let bytes: Uint8Array;
	try {
		bytes = await readPrefix(entry.path, input.maxBytes + 1);
	} catch {
		return { kind: "missing" };
	}
	const cut = bytes.length > input.maxBytes;
	const kept = cut ? bytes.subarray(0, cutAt(bytes, input.maxBytes)) : bytes;
	if (kept.includes(0)) return { kind: "not-text" };
	try {
		return {
			kind: "text",
			text: new TextDecoder("utf-8", { fatal: true }).decode(kept),
			cut,
		};
	} catch {
		return { kind: "not-text" };
	}
}

const LINE_FEED = 0x0a;

function cutAt(bytes: Uint8Array, max: number): number {
	const end = bytes.subarray(0, max + 1).lastIndexOf(LINE_FEED);
	if (end > 0) return end;
	let at = max;
	while (at > 0 && ((bytes[at] ?? 0) & 0xc0) === 0x80) at -= 1;
	return at;
}

async function readPrefix(path: string, limit: number): Promise<Uint8Array> {
	const handle = await open(
		path,
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
	);
	try {
		if (!(await handle.stat()).isFile()) {
			throw new Error(`${path} is not a regular file.`);
		}
		const buffer = new Uint8Array(limit);
		let length = 0;
		while (length < limit) {
			const { bytesRead } = await handle.read(
				buffer,
				length,
				limit - length,
				length,
			);
			if (bytesRead === 0) break;
			length += bytesRead;
		}
		return buffer.subarray(0, length);
	} finally {
		await handle.close();
	}
}
