import { type Flow, type FlowNode, nodeTexts } from "../../flow";
import type { HeldText } from "../../nodes";
import { ruleRefs, templateRefs } from "../../template";
import { checkNodeWith } from "../../validate";

export type Reader =
	| { node: string }
	| { output: string }
	| { variable: string };

export type FlowRead = {
	reader: Reader;
	name: string;
	path: string[];
	self: boolean;
	rule: boolean;
};

export type NodeRead = FlowRead & { reader: { node: string } };

type ReadText = Pick<HeldText, "text" | "kind" | "also" | "self">;

function readsIn(
	reader: { node: string },
	{ text, kind, also, self }: ReadText,
): NodeRead[] {
	const rule = kind === "rule";
	const refs = rule
		? ruleRefs(text).filter((ref) => !also.includes(ref.name))
		: templateRefs(text);
	return refs.map(({ name, path }) => ({ reader, name, path, self, rule }));
}

export function readsOf(node: FlowNode): NodeRead[] {
	const reader = { node: node.id };
	const texts = nodeTexts(node);
	return [
		...texts.filter((text) => text.kind !== "rule"),
		...texts.filter((text) => text.kind === "rule"),
	].flatMap((text) => readsIn(reader, text));
}

function textsInUse(node: FlowNode): ReadText[] {
	const texts: ReadText[] = [];
	const add = (text: ReadText) => {
		texts.push(text);
	};
	const skip = () => {};
	checkNodeWith(node, {
		error: skip,
		warning: skip,
		template: (text) => add({ text, kind: "template", also: [], self: false }),
		commandTemplate: (text) =>
			add({ text, kind: "command", also: [], self: false }),
		rule: (text, _subject, also = []) =>
			add({ text, kind: "rule", also, self: false }),
		eventRule: skip,
		dataRule: skip,
		routed: () => true,
		section: () => null,
	});
	return [...texts, ...nodeTexts(node).filter((text) => text.self)];
}

export function nodeReads(node: FlowNode): NodeRead[] {
	const reader = { node: node.id };
	return textsInUse(node).flatMap((text) => readsIn(reader, text));
}

export function flowReads(flow: Flow): FlowRead[] {
	const template = (reader: Reader, text: string): FlowRead[] =>
		templateRefs(text).map(({ name, path }) => ({
			reader,
			name,
			path,
			self: false,
			rule: false,
		}));
	return [
		...flow.nodes.flatMap(nodeReads),
		...flow.outputs.flatMap((output) =>
			template({ output: output.name }, output.value),
		),
		...(flow.variables ?? []).flatMap((variable) =>
			variable.initial === undefined
				? []
				: template({ variable: variable.name }, variable.initial),
		),
	];
}

export type DataLink = {
	from: string;
	to: string;
	refs: string[];
};

export function dataLinks(flow: Flow): DataLink[] {
	const nodes = new Set(flow.nodes.map((node) => node.id));
	for (const input of flow.inputs) nodes.delete(input.name);
	const links = new Map<string, DataLink>();
	for (const node of flow.nodes) {
		for (const { name, path } of nodeReads(node)) {
			if (name === node.id || !nodes.has(name)) continue;
			const key = `${name} ${node.id}`;
			let link = links.get(key);
			if (!link) {
				link = { from: name, to: node.id, refs: [] };
				links.set(key, link);
			}
			const ref = path.join(".");
			if (ref !== "" && !link.refs.includes(ref)) link.refs.push(ref);
		}
	}
	return [...links.values()];
}
