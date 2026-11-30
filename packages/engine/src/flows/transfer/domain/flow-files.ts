import {
	canonicalFlowJson,
	type Flow,
	type FlowIssue,
	type FlowSources,
	readFlow,
	suffixedName,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";

export type FlowExport = { fileName: string; json: string };

export type SavedFlow = { name: string; issues: FlowIssue[] };

export type StarterImport = { imported: string[]; skipped: string[] };

export function flowFile(name: string, flow: Flow): FlowExport {
	return { fileName: `${name}.json`, json: canonicalFlowJson(flow) };
}

export function namesOf(sources: FlowSources): Set<string> {
	return new Set(Object.keys(sources));
}

export function notValidFlow(name: string): Refusal {
	return new Refusal(
		"invalid",
		`The flow "${name}" is not valid. Fix it in the editor first.`,
	);
}

export function nameTaken(name: string, taken: ReadonlySet<string>): Refusal {
	return new Refusal(
		"conflict",
		`That project has a flow named "${name}" already. Copy it as "${suffixedName(name, taken)}" instead.`,
	);
}

export function importedFlow(json: string): Flow {
	let parsed: unknown;
	try {
		parsed = JSON.parse(json);
	} catch {
		throw new Refusal(
			"invalid",
			"This file is not a flow. Choose a flow file that Night Shift exported.",
		);
	}
	return flowOfFile(parsed);
}

export function flowOfFile(contents: unknown): Flow {
	const read = readFlow(contents);
	if (read.flow !== null) return read.flow;
	switch (read.why) {
		case "older":
			throw new Refusal(
				"invalid",
				"An older version of Night Shift made this file. Night Shift cannot import it.",
			);
		case "newer":
			throw new Refusal(
				"invalid",
				"A newer version of Night Shift made this flow. Update Night Shift to import it.",
			);
		case "invalid": {
			const issue = read.issues[0];
			const where = issue?.path ? ` at ${issue.path}` : "";
			throw new Refusal(
				"invalid",
				`This file is not a valid flow${where}: ${issue?.message ?? "check its format"}. Choose a flow file that Night Shift exported.`,
			);
		}
	}
}
