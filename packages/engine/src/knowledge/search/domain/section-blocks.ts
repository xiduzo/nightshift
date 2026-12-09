export type MarkdownBlock = {
	kind: "heading" | "fence" | "table" | "item" | "text";
	from: number;
	to: number;
	level?: number;
};

export type SectionLimits = {
	size: number;
	whole: number;
	hard: number;
	overlap: number;
};

export type SectionPiece = { line: number; text: string };

type Unit = {
	from: number;
	to: number;
	level: number | null;
	carried: boolean;
	part: string | null;
};

type Chunk = readonly Unit[];

const FENCE = /^\s*(`{3,}|~{3,})/;
const HEADING = /^\s{0,3}#{1,6}\s/;

export function isHeadingOnly(text: string): boolean {
	const lines = text.split("\n").filter((line) => line.trim() !== "");
	return lines.length > 0 && lines.every((line) => HEADING.test(line));
}

export function packBlocks(
	lines: readonly string[],
	blocks: readonly MarkdownBlock[],
	limits: SectionLimits,
): SectionPiece[] {
	const starts = [0];
	for (const line of lines) starts.push((starts.at(-1) ?? 0) + line.length + 1);
	const span = (from: number, to: number) =>
		(starts[to] ?? 0) - (starts[from - 1] ?? 0) - 1;
	const slice = (from: number, to: number) =>
		lines.slice(from - 1, to).join("\n");

	const units = blocks.flatMap((block) => unitsOf(block));
	return settled(grouped(units)).map((chunk) => ({
		line: chunk[0]?.from ?? 1,
		text: textOf(chunk),
	}));

	function unitsOf(block: MarkdownBlock): Unit[] {
		const { kind, from, to } = block;
		const whole: Unit = {
			from,
			to,
			level: kind === "heading" ? (block.level ?? 1) : null,
			carried: kind === "text",
			part: null,
		};
		const cuttable = kind === "table" || kind === "fence";
		if (!cuttable || span(from, to) <= limits.whole) return [whole];
		const marks = FENCE.exec(lines[from - 1] ?? "")?.[1] ?? "```";
		const closed =
			kind === "fence" && to > from && FENCE.test(lines[to - 1] ?? "");
		const head = kind === "table" ? slice(from, from + 1) : slice(from, from);
		const tail = kind === "fence" ? marks : "";
		const first = from + (kind === "table" ? 2 : 1);
		const last = closed ? to - 1 : to;
		if (first > last) return [whole];
		const budget = limits.size - head.length - tail.length - 2;
		const total = span(first, last);
		const target = Math.ceil(total / Math.ceil(total / budget));
		const parts: Unit[] = [];
		let start = first;
		const close = (end: number) => {
			const body = slice(start, end);
			parts.push({
				from: parts.length === 0 ? from : start,
				to: end,
				level: null,
				carried: false,
				part: [head, body, ...(tail === "" ? [] : [tail])].join("\n"),
			});
			start = end + 1;
		};
		for (let at = first; at <= last; at++) {
			const next = span(start, at + 1);
			if (at === last || next > budget || span(start, at) >= target) close(at);
		}
		return parts;
	}

	function sizeOf(chunk: Chunk): number {
		let size = 0;
		let open: Unit | null = null;
		let previous: Unit | null = null;
		const flush = () => {
			if (open && previous) size += span(open.from, previous.to) + 2;
			open = null;
		};
		for (const unit of chunk) {
			if (unit.part !== null) {
				flush();
				size += unit.part.length + 2;
			} else {
				open ??= unit;
				previous = unit;
			}
		}
		flush();
		return Math.max(0, size - 2);
	}

	function textOf(chunk: Chunk): string {
		const out: string[] = [];
		let open: Unit | null = null;
		let previous: Unit | null = null;
		const flush = () => {
			if (open && previous) out.push(slice(open.from, previous.to));
			open = null;
		};
		for (const unit of chunk) {
			if (unit.part !== null) {
				flush();
				out.push(unit.part);
			} else {
				open ??= unit;
				previous = unit;
			}
		}
		flush();
		return out.join("\n\n");
	}

	function fits(chunk: Chunk): boolean {
		return (
			chunk.every((unit) => unit.part === null) && sizeOf(chunk) <= limits.size
		);
	}

	function grouped(all: Chunk): Chunk[] {
		if (all.length === 0) return [];
		if (fits(all)) return [all];
		const levels = all.slice(1).flatMap((unit) => unit.level ?? []);
		if (levels.length === 0) return greedy(all);
		const top = Math.min(...levels);
		const groups: Unit[][] = [[]];
		for (const [i, unit] of all.entries()) {
			if (i > 0 && unit.level === top) groups.push([]);
			groups.at(-1)?.push(unit);
		}
		const out: Chunk[] = [];
		let open = false;
		for (const group of groups) {
			const made = grouped(group);
			const only = made.length === 1 ? made[0] : undefined;
			const before = out.at(-1);
			if (only && open && before && fits([...before, ...only])) {
				out[out.length - 1] = [...before, ...only];
			} else {
				out.push(...made);
				open = only !== undefined && fits(only);
			}
		}
		return out;
	}

	function greedy(all: Chunk): Chunk[] {
		const out: Chunk[] = [];
		let current: Unit[] = [];
		const flush = () => {
			if (current.length > 0) out.push(current);
			current = [];
		};
		for (const unit of all) {
			if (unit.part !== null) {
				flush();
				out.push([unit]);
				continue;
			}
			const joined = [...current, unit];
			const headings = current.every((u) => u.level !== null);
			if (
				current.length === 0 ||
				fits(joined) ||
				(headings && sizeOf(joined) <= limits.hard)
			) {
				current = joined;
				continue;
			}
			const carry = carriedFrom(current, unit);
			flush();
			current = [...carry, unit];
		}
		flush();
		return out;
	}

	function carriedFrom(chunk: Chunk, next: Unit): Unit[] {
		let at = chunk.length;
		while (at > 0) {
			const unit = chunk[at - 1];
			const end = chunk.at(-1);
			if (!unit?.carried || !end) break;
			if (span(unit.from, end.to) > limits.overlap) break;
			at--;
		}
		const carry = chunk.slice(at);
		if (carry.length === 0 || at === 0) return [];
		return sizeOf([...carry, next]) <= limits.hard ? carry : [];
	}

	function settled(chunks: Chunk[]): Chunk[] {
		const out = chunks.map((chunk) => [...chunk]);
		for (const [i, chunk] of out.entries()) {
			const next = out[i + 1];
			if (!next) break;
			let at = chunk.length;
			while (at > 0 && chunk[at - 1]?.level !== null) at--;
			if (at === chunk.length) continue;
			const moved = [...chunk.slice(at), ...next];
			if (sizeOf(moved) <= limits.hard || sizeOf(next) > limits.hard) {
				out[i] = chunk.slice(0, at);
				out[i + 1] = moved;
			}
		}
		const full = out.filter((chunk) => chunk.length > 0);
		const last = full.at(-1);
		const before = full.at(-2);
		if (
			last &&
			before &&
			last.every((unit) => unit.level !== null) &&
			sizeOf([...before, ...last]) <= limits.hard
		) {
			full.splice(-2, 2, [...before, ...last]);
		}
		return full;
	}
}
