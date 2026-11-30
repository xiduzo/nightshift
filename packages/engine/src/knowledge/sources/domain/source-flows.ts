import {
	FLOW_VERSION,
	type Flow,
	flowNameSchema,
	flowSchema,
	isKnowledgeKit,
	isKnowledgeOwnFolder,
	KNOWLEDGE_FOLDER_INPUT,
	KNOWLEDGE_OWN_FOLDERS_WORDS,
	type KnowledgeSource,
	type KnowledgeSourceKit,
	knowledgeKitInputs,
	knowledgeSourceBracesProblem,
	knowledgeSourceKind,
	knowledgeSourceKitSchema,
	type Schedule,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";

export type FlowMap = Readonly<Record<string, Flow | null>>;

export function isSourceSchedule(schedule: Schedule, name: string): boolean {
	return schedule.flow === name && schedule.cron !== undefined;
}

function folderProblem(folder: string): string | null {
	const parts = folder.split("/");
	if (
		folder === "" ||
		folder.startsWith("/") ||
		parts.includes("..") ||
		isKnowledgeOwnFolder(folder)
	) {
		return `Choose a folder inside the knowledge, for example docs. ${KNOWLEDGE_OWN_FOLDERS_WORDS}`;
	}
	return null;
}

function checkedInputs(source: KnowledgeSource): Record<string, string> {
	const declared = knowledgeKitInputs(source.kit);
	const braces = knowledgeSourceBracesProblem(source);
	if (braces) throw new Refusal("invalid", braces);
	const inputs: Record<string, string> = {};
	for (const [name, value] of Object.entries(source.inputs)) {
		if (!declared.some((input) => input.name === name)) {
			throw new Refusal("invalid", `This source has no field "${name}".`);
		}
		const text = value.trim();
		if (text !== "") inputs[name] = text;
	}
	const missing = declared.filter(
		(input) => input.required && !input.default && !inputs[input.name],
	);
	if (missing.length > 0) {
		throw new Refusal(
			"invalid",
			`Fill in ${missing.map((input) => input.label ?? input.name).join(", ")}.`,
		);
	}
	const folder = inputs[KNOWLEDGE_FOLDER_INPUT];
	const problem = folder === undefined ? null : folderProblem(folder);
	if (problem) throw new Refusal("invalid", problem);
	return inputs;
}

function sourceFlow(
	kit: KnowledgeSourceKit,
	inputs: Record<string, string>,
	device: string | undefined,
) {
	const kind = knowledgeSourceKind(kit);
	return flowSchema.parse({
		version: FLOW_VERSION,
		description: `Knowledge: ${kind.label}. Edit it on the Knowledge page.`,
		start: "sync",
		nodes: [
			{
				id: "sync",
				type: "call",
				label: kind.label,
				position: { x: 0, y: 0 },
				flow: kit,
				inputs,
				...(device !== undefined ? { device } : {}),
			},
		],
		edges: [],
	});
}

export function sourceOf(flow: Flow): KnowledgeSource | null {
	const [node, ...others] = flow.nodes;
	if (!node || others.length > 0 || flow.edges.length > 0) return null;
	if (node.type !== "call" || node.each !== undefined) return null;
	const kit = knowledgeSourceKitSchema.safeParse(node.flow);
	if (!kit.success) return null;
	if (Object.values(node.inputs).some((value) => value.includes("{{"))) {
		return null;
	}
	return { kit: kit.data, inputs: { ...node.inputs } };
}

export function foldersOf(flow: Flow): string[] {
	const folders = new Set<string>();
	for (const node of flow.nodes) {
		if (node.type !== "call" || !isKnowledgeKit(node.flow)) continue;
		const bound = node.inputs[KNOWLEDGE_FOLDER_INPUT];
		const folder =
			bound !== undefined
				? bound
				: knowledgeKitInputs(node.flow).find(
						(input) => input.name === KNOWLEDGE_FOLDER_INPUT,
					)?.default;
		if (folder !== undefined && folder !== "" && !folder.includes("{{")) {
			folders.add(folder);
		}
	}
	return [...folders].sort();
}

export function foldersOthersFill(flows: FlowMap, name?: string): Set<string> {
	return new Set(
		Object.entries(flows).flatMap(([other, flow]) =>
			other === name || !flow ? [] : foldersOf(flow),
		),
	);
}

function free(base: string, taken: ReadonlySet<string>): string {
	if (!taken.has(base)) return base;
	for (let n = 2; ; n++) {
		const name = `${base}-${n}`;
		if (!taken.has(name)) return name;
	}
}

export function savedSource(input: {
	source: KnowledgeSource;
	name?: string;
	flows: FlowMap;
	here: { device: string };
}): { name: string; flow: Flow } {
	const { source, name, flows } = input;
	const inputs = checkedInputs(source);
	let current: KnowledgeSource | null = null;
	let placed: string | undefined;
	if (name !== undefined) {
		const flow = flows[name];
		current = flow ? sourceOf(flow) : null;
		const node = flow?.nodes[0];
		placed = node?.type === "call" ? node.device : undefined;
		if (!current) {
			throw new Refusal(
				"not-found",
				"This project has no such source. It may have been removed.",
			);
		}
	}
	const others = foldersOthersFill(flows, name);
	const wanted = inputs[KNOWLEDGE_FOLDER_INPUT];
	if (wanted !== undefined) {
		if (others.has(wanted)) {
			throw new Refusal(
				"conflict",
				`Another source fills the folder ${wanted}. Choose another folder.`,
			);
		}
	} else {
		const kept =
			current?.kit === source.kit
				? current.inputs[KNOWLEDGE_FOLDER_INPUT]
				: undefined;
		const base =
			kept ??
			knowledgeKitInputs(source.kit).find(
				(input) => input.name === KNOWLEDGE_FOLDER_INPUT,
			)?.default ??
			"knowledge";
		inputs[KNOWLEDGE_FOLDER_INPUT] =
			kept !== undefined && !others.has(kept) ? kept : free(base, others);
	}
	const saved =
		name ??
		free(knowledgeSourceKind(source.kit).flowName, new Set(Object.keys(flows)));
	flowNameSchema.parse(saved);
	const device = knowledgeSourceKind(source.kit).local
		? (placed ?? input.here.device)
		: undefined;
	return { name: saved, flow: sourceFlow(source.kit, inputs, device) };
}

export function withSourceSchedule(
	schedules: readonly Schedule[],
	name: string,
	times: { cron: string } | null,
): Schedule[] {
	const index = schedules.findIndex((schedule) =>
		isSourceSchedule(schedule, name),
	);
	if (times === null) {
		return schedules.filter((_, at) => at !== index);
	}
	const existing = index === -1 ? undefined : schedules[index];
	const kept = existing ?? {
		id: free(name, new Set(schedules.map((schedule) => schedule.id))),
		flow: name,
		inputs: {},
		enabled: true,
	};
	const schedule: Schedule = {
		...kept,
		...times,
		enabled: true,
	};
	return index === -1
		? [...schedules, schedule]
		: schedules.map((other, at) => (at === index ? schedule : other));
}
