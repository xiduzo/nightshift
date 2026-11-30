import { closeSync, openSync, readSync, statSync } from "node:fs";

const LOG_READ_BYTES = 64 * 1024;

export function readServiceLog(path: string): string | null {
	let fd: number;
	try {
		fd = openSync(path, "r");
	} catch {
		return null;
	}
	try {
		const size = statSync(path).size;
		const length = Math.min(size, LOG_READ_BYTES);
		const buffer = Buffer.alloc(length);
		readSync(fd, buffer, 0, length, size - length);
		return buffer.toString("utf8").replace(/^\uFFFD+/, "");
	} finally {
		closeSync(fd);
	}
}
