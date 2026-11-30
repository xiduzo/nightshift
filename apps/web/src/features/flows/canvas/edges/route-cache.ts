import type { FlowNode } from "@nightshift/flows";
import type { EdgeGroup } from "./edge-groups";
import type { EdgeRoute, Point } from "./edge-route";

export type RouteRecord = {
	route: EdgeRoute;
	from: Point;
	to: Point;
	outcomes: string[];
	ends?: [string, string];
};

export type EndOf = (nodeId: string) => string;

export type RouteBook = Record<string, RouteRecord>;

const STORAGE_PREFIX = "nightshift:flow-routes:";

export function recordRoutes(
	nodes: readonly Pick<FlowNode, "id" | "position">[],
	groups: readonly EdgeGroup[],
	routes: ReadonlyMap<string, EdgeRoute>,
	endOf?: EndOf,
): RouteBook {
	const at = new Map(nodes.map((node) => [node.id, node.position]));
	const book: RouteBook = {};
	for (const group of groups) {
		const route = routes.get(group.key);
		const from = at.get(group.from);
		const to = at.get(group.to);
		if (!route || !from || !to) continue;
		const ends = endsOf(group, endOf);
		book[group.key] = {
			route,
			from,
			to,
			outcomes: group.edges.map((edge) => edge.outcome),
			...(ends[0] !== group.from || ends[1] !== group.to ? { ends } : {}),
		};
	}
	return book;
}

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

function endsOf(group: EdgeGroup, endOf: EndOf | undefined): [string, string] {
	return [endOf?.(group.from) ?? group.from, endOf?.(group.to) ?? group.to];
}

export function routeOf(
	book: RouteBook,
	group: EdgeGroup,
	at: ReadonlyMap<string, Point>,
	endOf?: EndOf,
): EdgeRoute | undefined {
	const record = book[group.key];
	const from = at.get(group.from);
	const to = at.get(group.to);
	if (!record || !from || !to) return undefined;
	if (!same(record.from, from) || !same(record.to, to)) return undefined;
	const outcomes = group.edges.map((edge) => edge.outcome);
	if (outcomes.join("\u0000") !== record.outcomes.join("\u0000")) {
		return undefined;
	}
	const [source, target] = record.ends ?? [group.from, group.to];
	const ends = endsOf(group, endOf);
	if (source !== ends[0] || target !== ends[1]) return undefined;
	return record.route;
}

export function readRoutes(key: string): RouteBook {
	try {
		const stored = globalThis.localStorage?.getItem(STORAGE_PREFIX + key);
		const book: unknown = stored ? JSON.parse(stored) : {};
		return book && typeof book === "object" ? (book as RouteBook) : {};
	} catch {
		return {};
	}
}

export function writeRoutes(key: string, book: RouteBook): void {
	try {
		globalThis.localStorage?.setItem(
			STORAGE_PREFIX + key,
			JSON.stringify(book),
		);
	} catch {}
}
