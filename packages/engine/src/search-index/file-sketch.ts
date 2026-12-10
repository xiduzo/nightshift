const SHINGLE_WORDS = 5;
const SKETCH_SIZE = 256;
const SAMPLE_LEAST = 16;
const VERSION_SHARE = 0.7;
const SECTION_LEAST = 8;
const INSIDE_SHARE = 0.9;

function wordHash(word: string): number {
	let hash = 2166136261;
	for (let at = 0; at < word.length; at++) {
		hash = Math.imul(hash ^ word.charCodeAt(at), 16777619);
	}
	return hash;
}

function mixed(hash: number): number {
	let h = hash;
	h = Math.imul(h ^ (h >>> 16), 2246822507);
	h = Math.imul(h ^ (h >>> 13), 3266489909);
	return (h ^ (h >>> 16)) >>> 0;
}

function shingleHashes(text: string, into = new Set<number>()): Set<number> {
	const words = (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map(
		wordHash,
	);
	for (let at = 0; at + SHINGLE_WORDS <= words.length; at++) {
		let hash = 0;
		for (let i = 0; i < SHINGLE_WORDS; i++) {
			hash = Math.imul(hash ^ (words[at + i] ?? 0), 16777619);
		}
		into.add(mixed(hash));
	}
	return into;
}

const topOf = (sketch: Uint32Array) =>
	sketch.length < SKETCH_SIZE ? Number.POSITIVE_INFINITY : (sketch.at(-1) ?? 0);

export function fileSketch(texts: readonly string[]): Uint32Array {
	const hashes = new Set<number>();
	for (const text of texts) shingleHashes(text, hashes);
	return Uint32Array.from([...hashes].sort((a, b) => a - b)).slice(
		0,
		SKETCH_SIZE,
	);
}

export function sketchBytes(sketch: Uint32Array): Uint8Array {
	return new Uint8Array(sketch.buffer.slice(0));
}

export function sketchOf(bytes: Uint8Array | null): Uint32Array {
	if (!bytes) return new Uint32Array(0);
	const whole = bytes.byteLength - (bytes.byteLength % 4);
	return new Uint32Array(bytes.slice(0, whole).buffer);
}

type Overlap = { both: number; a: number; b: number };

function overlap(a: Uint32Array, b: Uint32Array): Overlap | null {
	const limit = Math.min(topOf(a), topOf(b));
	let [i, j, both] = [0, 0, 0];
	while (i < a.length && j < b.length) {
		const [x, y] = [a[i] ?? 0, b[j] ?? 0];
		if (x > limit || y > limit) break;
		if (x === y) both += 1;
		if (x <= y) i += 1;
		if (y <= x) j += 1;
	}
	while (i < a.length && (a[i] ?? 0) <= limit) i += 1;
	while (j < b.length && (b[j] ?? 0) <= limit) j += 1;
	return Math.min(i, j) < SAMPLE_LEAST ? null : { both, a: i, b: j };
}

export function areVersions(
	a: Uint32Array,
	b: Uint32Array,
	share = VERSION_SHARE,
): boolean {
	const found = overlap(a, b);
	return found !== null && found.both / Math.min(found.a, found.b) >= share;
}

export function sectionInside(text: string, file: Uint32Array): boolean {
	const limit = topOf(file);
	const held = new Set(file);
	let [sampled, both] = [0, 0];
	for (const hash of shingleHashes(text)) {
		if (hash > limit) continue;
		sampled += 1;
		if (held.has(hash)) both += 1;
	}
	return sampled >= SECTION_LEAST && both / sampled >= INSIDE_SHARE;
}
