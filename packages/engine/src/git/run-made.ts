import { isRunsBranch } from "./worktree-places";

type LogLine = {
	old: string;
	now: string;
	by: string;
	why: string;
	text: string;
};

export type RunLogs = { branch: string; head: string };

const MADE = [
	/^commit( \([a-z]+\))?: /,
	/^(rebase|pull)\b.*? \((pick|reword|edit|squash|fixup|continue)\): /,
	/^(cherry-pick|revert|am): (?!fast-forward$)/,
	/^(merge|pull) .*: Merge made by /,
];
const RENAMED = /^Branch: renamed refs\/heads\/(\S+) to refs\/heads\/\S+$/;

function linesOf(log: string): LogLine[] {
	return log.split("\n").flatMap((text) => {
		const found = /^([0-9a-f]+) ([0-9a-f]+) (.*?)(?:\t(.*))?$/.exec(text);
		if (!found) return [];
		const [, old = "", now = "", by = "", why = ""] = found;
		return [{ old, now, by, why, text }];
	});
}

const isZero = (id: string) => /^0+$/.test(id);

export function firstCommit(log: string): string | null {
	const [first] = linesOf(log);
	return first && isZero(first.old) ? first.now : null;
}

export function movesOf(log: string): string[] {
	return linesOf(log)
		.filter((line) => !isZero(line.old) && line.old !== line.now)
		.map((line) => `${line.old}>${line.now}`);
}

export function runMade(
	logs: RunLogs,
	run: {
		shortId: string;
		branch: string;
		tip: string;
		handed: string | null;
		forward: ReadonlyMap<string, readonly string[]>;
		bornOn: string | null;
		only: readonly string[];
	},
): boolean {
	const head = linesOf(logs.head);
	const sameMove = new Set(head.map((line) => line.text));
	const made = new Set(
		head
			.filter(({ why }) => MADE.some((kind) => kind.test(why)))
			.map((line) => line.now),
	);
	if (!run.only.every((commit) => made.has(commit))) return false;
	const names = [run.branch];
	let at = run.tip;
	for (const line of linesOf(logs.branch).reverse()) {
		if (at === run.handed) return true;
		if (line.now !== at) return false;
		at = line.old;
		if (isZero(line.old)) {
			return (
				line.now === run.bornOn ||
				made.has(line.now) ||
				names.some((name) => isRunsBranch(run.shortId, name)) ||
				head.some(
					({ now, by, why }) =>
						now === line.now &&
						by === line.by &&
						names.some(
							(name) =>
								why.startsWith("checkout: moving from ") &&
								why.endsWith(` to ${name}`),
						),
				)
			);
		}
		const renamed = RENAMED.exec(line.why)?.[1];
		if (renamed !== undefined && line.old === line.now) names.push(renamed);
		else if (
			!sameMove.has(line.text) &&
			!made.has(line.now) &&
			!(run.forward.get(`${line.old}>${line.now}`) ?? [undefined]).every(
				(commit) => commit !== undefined && made.has(commit),
			)
		)
			return false;
	}
	return at === run.handed;
}
