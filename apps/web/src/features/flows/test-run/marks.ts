import type { PinRef } from "@nightshift/client";
import {
	type Flow,
	isRecord,
	standInOutcomes,
	standsIn,
} from "@nightshift/flows";

export type TestMarks = {
	readonly pinned: Readonly<Record<string, PinRef>>;
	readonly skipped: Readonly<Record<string, string>>;
};

export type TestMark =
	| { kind: "pinned"; pin: PinRef }
	| { kind: "skipped"; outcome: string };

export const NO_MARKS: TestMarks = { pinned: {}, skipped: {} };

export const TEST_MARKS_MAX = 50;

export function marksKey(projectId: string, flowName: string): string {
	return `nightshift:test:${projectId}:${flowName}`;
}

export function parseMarks(raw: string | null | undefined): TestMarks {
	if (!raw) return NO_MARKS;
	let value: unknown;
	try {
		value = JSON.parse(raw);
	} catch {
		return NO_MARKS;
	}
	if (!isRecord(value)) return NO_MARKS;
	const pinned: Record<string, PinRef> = {};
	if (isRecord(value.pinned)) {
		for (const [nodeId, pin] of Object.entries(value.pinned)) {
			if (isRecord(pin) && isId(nodeId) && isId(pin.runId) && isId(pin.stepId))
				pinned[nodeId] = { runId: pin.runId, stepId: pin.stepId };
		}
	}
	const skipped: Record<string, string> = {};
	if (isRecord(value.skipped)) {
		for (const [nodeId, outcome] of Object.entries(value.skipped)) {
			if (isId(nodeId) && isId(outcome) && !Object.hasOwn(pinned, nodeId))
				skipped[nodeId] = outcome;
		}
	}
	return { pinned, skipped };
}

export function readMarks(
	storage: Pick<Storage, "getItem"> | undefined,
	key: string,
): TestMarks {
	try {
		return parseMarks(storage?.getItem(key));
	} catch {
		return NO_MARKS;
	}
}

export function writeMarks(
	storage: Pick<Storage, "setItem" | "removeItem"> | undefined,
	key: string,
	marks: TestMarks,
): void {
	try {
		if (markCount(marks).total === 0) storage?.removeItem(key);
		else storage?.setItem(key, JSON.stringify(marks));
	} catch {}
}

export function pruneMarks(
	marks: TestMarks,
	flow: Pick<Flow, "nodes">,
): TestMarks {
	const nodes = new Map(flow.nodes.map((node) => [node.id, node]));
	const pinned = Object.entries(marks.pinned).filter(([nodeId]) => {
		const node = nodes.get(nodeId);
		return node !== undefined && standsIn(node);
	});
	const skipped = Object.entries(marks.skipped).filter(([nodeId, outcome]) => {
		const node = nodes.get(nodeId);
		return node !== undefined && standInOutcomes(node).includes(outcome);
	});
	if (
		pinned.length === Object.keys(marks.pinned).length &&
		skipped.length === Object.keys(marks.skipped).length
	)
		return marks;
	return {
		pinned: Object.fromEntries(pinned),
		skipped: Object.fromEntries(skipped),
	};
}

export function markOf(marks: TestMarks, nodeId: string): TestMark | null {
	const pin = Object.hasOwn(marks.pinned, nodeId)
		? marks.pinned[nodeId]
		: undefined;
	if (pin) return { kind: "pinned", pin };
	const outcome = Object.hasOwn(marks.skipped, nodeId)
		? marks.skipped[nodeId]
		: undefined;
	return outcome === undefined ? null : { kind: "skipped", outcome };
}

export function markNode(
	marks: TestMarks,
	nodeId: string,
	mark: TestMark | null,
): TestMarks {
	const { [nodeId]: _pin, ...pinned } = marks.pinned;
	const { [nodeId]: _skip, ...skipped } = marks.skipped;
	return {
		pinned:
			mark?.kind === "pinned" ? { ...pinned, [nodeId]: mark.pin } : pinned,
		skipped:
			mark?.kind === "skipped"
				? { ...skipped, [nodeId]: mark.outcome }
				: skipped,
	};
}

export function isFull(marks: TestMarks, nodeId: string): boolean {
	return (
		markOf(marks, nodeId) === null && markCount(marks).total >= TEST_MARKS_MAX
	);
}

export type MarkCount = { pinned: number; skipped: number; total: number };

export function markCount(marks: TestMarks): MarkCount {
	const pinned = Object.keys(marks.pinned).length;
	const skipped = Object.keys(marks.skipped).length;
	return { pinned, skipped, total: pinned + skipped };
}

export function marksText({ pinned, skipped }: MarkCount): string {
	return [
		pinned > 0 ? `${pinned} pinned` : null,
		skipped > 0 ? `${skipped} skipped` : null,
	]
		.filter((part) => part !== null)
		.join(" · ");
}

export function testRequest(marks: TestMarks):
	| {
			pinned?: Record<string, PinRef>;
			skipped?: Record<string, string>;
	  }
	| undefined {
	const { pinned, skipped } = markCount(marks);
	if (pinned + skipped === 0) return undefined;
	return {
		...(pinned > 0 ? { pinned: { ...marks.pinned } } : {}),
		...(skipped > 0 ? { skipped: { ...marks.skipped } } : {}),
	};
}

function isId(value: unknown): value is string {
	return typeof value === "string" && value !== "" && value.length <= 200;
}
