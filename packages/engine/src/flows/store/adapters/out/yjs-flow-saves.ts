import { randomUUID } from "node:crypto";
import { FLOW_VERSION, type Flow } from "@nightshift/flows";
import type * as Y from "yjs";
import type { FlowDocument, FlowHistory } from "../../../../documents";
import {
	changesSince,
	type FlowRevision,
	type RevisionKind,
	same,
} from "../../domain/flow-json";
import { flowNotFound, foreignFlow } from "../../domain/flow-save";
import {
	nodeWithShape,
	type OutputType,
	outputsWithTypes,
	type StepShapes,
} from "../../domain/inferred";
import {
	applyFlow,
	flowJson,
	lastRevision,
	mapsOf,
	newFlowMap,
	plain,
	scanFlows,
} from "./yjs-flow-encoding";

async function addRevision(
	document: FlowHistory,
	flowId: string,
	revision: Omit<FlowRevision, "changes">,
	last: FlowRevision | undefined,
): Promise<void> {
	const stored = plain(revision);
	const entry = { ...stored, ...changesSince(last, stored.flow) };
	await document.history.change(() => {
		document.history.doc.getArray(flowId).push([entry]);
	});
}

export async function saveFlow(
	document: FlowHistory,
	input: {
		name: string;
		flow: Flow;
		kind: RevisionKind;
		personId: string | null;
		deviceId: string;
		at: number;
	},
): Promise<{ flowId: string; revisionId: string | null }> {
	const maps = mapsOf(document);
	const scan = scanFlows(document);
	const found = scan.entries.find((entry) => entry.name === input.name);
	if (found && found.format !== "current") {
		throw foreignFlow(input.name, found.format);
	}
	const snapshot = { ...input.flow, version: FLOW_VERSION };
	const flowId = found?.flowId ?? randomUUID();
	const last = lastRevision(document, flowId);
	const revisionId =
		last !== undefined && same(last.flow, snapshot) ? null : randomUUID();

	await document.current.change(() => {
		if (maps.meta.get("projectId") !== document.projectId) {
			maps.meta.set("projectId", document.projectId);
		}
		const map = found?.map ?? newFlowMap(maps.flows, flowId, input.at);
		if (map.get("name") !== input.name) map.set("name", input.name);
		applyFlow(map, input.flow);
		for (const copy of scan.copies.get(flowId) ?? []) {
			maps.flows.delete(copy);
		}
	});
	if (revisionId !== null) {
		await addRevision(
			document,
			flowId,
			{
				id: revisionId,
				at: input.at,
				personId: input.personId,
				deviceId: input.deviceId,
				kind: input.kind,
				flow: snapshot,
			},
			last,
		);
	}
	return { flowId, revisionId };
}

export async function keepShapes(
	document: FlowHistory,
	input: {
		name: string;
		node: { id: string; type: string };
		shapes: StepShapes;
		deviceId: string;
		at: number;
	},
): Promise<string | null> {
	const scan = scanFlows(document);
	const found = scan.entries.find((entry) => entry.name === input.name);
	if (found?.format !== "current") return null;
	const store = found.map.get("nodes") as Y.Map<unknown>;
	const node = nodeWithShape(
		store.get(input.node.id),
		input.node.type,
		input.shapes,
	);
	if (node === null) return null;

	await document.current.change(() => {
		store.set(input.node.id, plain(node));
		for (const copy of scan.copies.get(found.flowId) ?? []) {
			mapsOf(document).flows.delete(copy);
		}
	});
	const revisionId = randomUUID();
	const flow = flowJson(found.map);
	await addRevision(
		document,
		found.flowId,
		{
			id: revisionId,
			at: input.at,
			personId: null,
			deviceId: input.deviceId,
			kind: "infer",
			flow: { ...flow, version: FLOW_VERSION },
		},
		lastRevision(document, found.flowId),
	);
	return revisionId;
}

export async function keepOutputTypes(
	document: FlowHistory,
	input: {
		name: string;
		types: readonly OutputType[];
		deviceId: string;
		at: number;
	},
): Promise<string | null> {
	const scan = scanFlows(document);
	const found = scan.entries.find((entry) => entry.name === input.name);
	if (found?.format !== "current") return null;
	const scalars = found.map.get("scalars") as Y.Map<unknown>;
	const outputs = outputsWithTypes(scalars.get("outputs"), input.types);
	if (outputs === null) return null;

	await document.current.change(() => {
		scalars.set("outputs", plain(outputs));
		for (const copy of scan.copies.get(found.flowId) ?? []) {
			mapsOf(document).flows.delete(copy);
		}
	});
	const revisionId = randomUUID();
	const flow = flowJson(found.map);
	await addRevision(
		document,
		found.flowId,
		{
			id: revisionId,
			at: input.at,
			personId: null,
			deviceId: input.deviceId,
			kind: "infer",
			flow: { ...flow, version: FLOW_VERSION },
		},
		lastRevision(document, found.flowId),
	);
	return revisionId;
}

export async function removeFlow(
	document: FlowDocument,
	name: string,
): Promise<void> {
	const maps = mapsOf(document);
	const scan = scanFlows(document);
	const found = scan.entries.find(
		(entry) => entry.name === name && entry.format !== "newer",
	);
	if (!found) throw flowNotFound(name);
	await document.current.change(() => {
		for (const flowId of [
			found.flowId,
			...(scan.copies.get(found.flowId) ?? []),
		]) {
			maps.flows.delete(flowId);
		}
	});
}
