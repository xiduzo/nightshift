import { type Flow, flowSchema, newFlow } from "@nightshift/flows";
import type { metroLayout } from "./metro-layout";

const at = { x: 0, y: 0 };
export const command = (id: string) => ({
	id,
	type: "command",
	command: "true",
	position: at,
});
export const end = (
	id: string,
	status: "done" | "failed" | "nothing-to-do",
) => ({
	id,
	type: "end",
	status,
	position: at,
});
export const gate = (id: string) => ({
	id,
	type: "decision",
	by: "person",
	prompt: "Merge?",
	options: [{ name: "yes" }, { name: "no" }],
	position: at,
});
export const edge = (from: string, outcome: string, to: string) => ({
	id: `${from}-${outcome}-${to}`,
	from,
	outcome,
	to,
});

export function flowOf(nodes: object[], edges: object[], start = "list"): Flow {
	return flowSchema.parse({ ...newFlow(), start, nodes, edges });
}

export const renovate = flowOf(
	[
		command("list"),
		command("take"),
		command("review"),
		command("fix"),
		command("merge"),
		end("none", "nothing-to-do"),
		end("report", "done"),
	],
	[
		edge("list", "pass", "take"),
		edge("list", "fail", "none"),
		edge("take", "pass", "review"),
		edge("review", "pass", "merge"),
		edge("review", "fail", "fix"),
		edge("fix", "pass", "merge"),
		edge("merge", "pass", "take"),
		edge("take", "fail", "report"),
	],
);

export function station(map: ReturnType<typeof metroLayout>, id: string) {
	const found = map.stations.find((s) => s.node.id === id);
	if (!found) throw new Error(`no station ${id}`);
	return found;
}

export const lineOf = (
	map: ReturnType<typeof metroLayout>,
	from: string,
	to: string,
) => {
	const found = map.lines.find((l) => l.from === from && l.to === to);
	if (!found) throw new Error(`no line ${from} → ${to}`);
	return found;
};
