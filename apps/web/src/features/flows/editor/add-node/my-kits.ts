import {
	callersOf,
	type Flow,
	folderNeeds,
	type ProjectFlowMap,
} from "@nightshift/flows";
import { type CatalogEntry, firstSentence, SUBFLOW_ICON } from "./catalog";

export type OtherProject = {
	projectId: string;
	project: string;
	flows: ProjectFlowMap;
};

function reused(flows: ProjectFlowMap): [string, Flow][] {
	return Object.entries(flows)
		.filter(
			(entry): entry is [string, Flow] =>
				entry[1] !== null && callersOf(entry[0], flows).length > 0,
		)
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

function entry(
	name: string,
	flow: Flow,
	flows: ProjectFlowMap,
	from?: { projectId: string; project: string },
): CatalogEntry {
	const needsFolder = folderNeeds(flow, { flows, name }).length > 0;
	return {
		key: from ? `flow:${from.projectId}/${name}` : `flow:${name}`,
		family: "compose",
		takes: "nothing",
		label: name,
		blurb: firstSentence(flow.description),
		icon: SUBFLOW_ICON,
		keywords: [
			"my kits",
			"kit",
			"subflow",
			...name.split("-"),
			...(from ? [from.project] : []),
		],
		...(from ? { badge: from.project } : {}),
		...(needsFolder ? { needsFolder: true as const } : {}),
		add: { kind: "kit", flow: name, ...(from ? { from } : {}) },
	};
}

export function myKitEntries({
	flowName,
	draft,
	flows,
	others,
}: {
	flowName: string;
	draft: Flow;
	flows: ProjectFlowMap | undefined;
	others: readonly OtherProject[];
}): CatalogEntry[] {
	if (!flows) return [];
	const here: ProjectFlowMap = { ...flows, [flowName]: draft };
	const own = reused(here)
		.filter(([name]) => name !== flowName)
		.map(([name, flow]) => entry(name, flow, here));
	const copies = [...others]
		.sort((a, b) => a.project.localeCompare(b.project))
		.flatMap(({ projectId, project, flows: theirs }) =>
			reused(theirs)
				.filter(
					([name, flow]) => JSON.stringify(here[name]) !== JSON.stringify(flow),
				)
				.map(([name, flow]) =>
					entry(name, flow, theirs, { projectId, project }),
				),
		);
	return [...own, ...copies];
}
