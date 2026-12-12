import { describe, expect, test } from "bun:test";
import { treeOf } from "./agent-processes";
import type { ProcessRow } from "./process-table";

const row = (
	pid: number,
	ppid: number,
	pgid: number,
	startedAt = "first",
): ProcessRow => ({ pid, ppid, pgid, startedAt });

const NIGHT_SHIFT = row(process.pid, 1, process.pid);
const never = () => false;
const groups = (tree: { groups: Set<number> }) =>
	[...tree.groups].sort((a, b) => a - b);
const pids = (tree: { pids: Map<number, string> }) =>
	[...tree.pids.keys()].sort((a, b) => a - b);

describe("the processes that get a signal", () => {
	test("an agent that is Night Shift's own child: its group, its children and their groups", () => {
		const tree = treeOf(
			[
				row(1, 0, 1),
				NIGHT_SHIFT,
				row(500, process.pid, 500),
				row(501, 500, 500),
				row(502, 501, 502),
				row(503, 1, 500),
				row(900, 1, 900),
				row(901, process.pid, process.pid),
			],
			[500],
			never,
		);

		expect(pids(tree)).toEqual([500, 501, 502, 503]);
		expect(groups(tree)).toEqual([500, 502]);
	});

	test("a leader that ended, whose process id another process has now, gets no signal", () => {
		const stranger = [row(500, 1, 500, "later"), row(504, 500, 500, "later")];

		const tree = treeOf([NIGHT_SHIFT, ...stranger], [], never);

		expect(pids(tree)).toEqual([]);
		expect(groups(tree)).toEqual([]);
	});

	test("a process seen before counts only with the same start: a group is not kept by its number", () => {
		const seen = new Map([
			[501, "first"],
			[502, "first"],
		]);
		const same = (one: ProcessRow) => seen.get(one.pid) === one.startedAt;

		const tree = treeOf(
			[
				NIGHT_SHIFT,
				row(501, 1, 500, "later"),
				row(505, 501, 500, "later"),
				row(502, 1, 502),
				row(506, 502, 506),
			],
			[],
			same,
		);

		expect(pids(tree)).toEqual([502, 506]);
		expect(groups(tree)).toEqual([502, 506]);
	});

	test("Night Shift's own group and process 1 are never in it", () => {
		const tree = treeOf(
			[
				row(1, 0, 1),
				NIGHT_SHIFT,
				row(500, process.pid, 500),
				row(507, 500, process.pid),
				row(508, 500, 1),
				row(509, 500, 0),
			],
			[500],
			never,
		);

		expect(groups(tree)).toEqual([500]);
		expect(pids(tree)).not.toContain(process.pid);
		expect(pids(tree)).not.toContain(1);
	});

	test("with no process table, only the groups of Night Shift's own children", () => {
		const tree = treeOf(undefined, [500], () => true);

		expect(pids(tree)).toEqual([]);
		expect(groups(tree)).toEqual([500]);
	});
});
