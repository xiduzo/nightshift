import type { MetroLine, MetroMap } from "./metro-model";

export type After = {
	lines: Set<string>;
	stations: Set<string>;
	ends: number;
};

export function afterStation(map: MetroMap, nodeId: string): After {
	const outgoing = new Map<string, MetroLine[]>();
	for (const line of map.lines) {
		const group = outgoing.get(line.from);
		if (group) group.push(line);
		else outgoing.set(line.from, [line]);
	}
	const stations = new Set([nodeId]);
	const lines = new Set<string>();
	const queue = [nodeId];
	while (queue.length > 0) {
		const id = queue.shift() as string;
		for (const line of outgoing.get(id) ?? []) {
			lines.add(line.id);
			if (stations.has(line.to)) continue;
			stations.add(line.to);
			queue.push(line.to);
		}
	}
	const ends = map.stations.filter(
		(station) =>
			stations.has(station.node.id) &&
			station.node.id !== nodeId &&
			station.ghost === null &&
			station.node.type === "end",
	).length;
	return { lines, stations, ends };
}
