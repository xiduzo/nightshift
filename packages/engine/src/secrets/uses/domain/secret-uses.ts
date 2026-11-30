import type { NotRead } from "../../../contract";

export const SECRET_USE_INTERVAL_MS = 60_000;

export function dueUses(
	used: ReadonlyMap<string, number>,
	names: Iterable<string>,
	at: number,
): Map<string, number> | null {
	const due = [...new Set(names)].filter((name) => {
		const last = used.get(name);
		return last === undefined || Math.abs(at - last) >= SECRET_USE_INTERVAL_MS;
	});
	if (due.length === 0) return null;
	const next = new Map(used);
	for (const name of due) next.set(name, at);
	return next;
}

export type Resolved = {
	vars: Record<string, string | undefined>;
	fromProject: ReadonlySet<string>;
	unreachable: boolean;
	projectUnreachable: boolean;
	personalHere: boolean;
};

export function notRead({
	unreachable,
	projectUnreachable,
	personalHere,
}: Resolved): NotRead {
	return {
		...(unreachable ? { unreachable } : {}),
		...(projectUnreachable ? { projectUnreachable } : {}),
		...(personalHere ? { personalHere } : {}),
	};
}
