import {
	type Flow,
	type FlowSection,
	parentSection,
	removeSection,
} from "@nightshift/flows";
import { toast } from "sonner";
import type { EditingSession } from "../session";
import type { SubflowMade } from "./make-subflow";
import { sectionName, sectionProblemText } from "./section-problems";

export function sectionEdits(session: EditingSession) {
	const makeSection = (
		nodeIds: readonly string[],
		sectionIds: readonly string[] = [],
	) => {
		const { draft } = session.get();
		const result = session.makeSection(nodeIds, sectionIds);
		if (result.ok) return;
		toast.error("Could not make a section", {
			description: result.problems
				.map((problem) => sectionProblemText(draft, problem))
				.join(" "),
		});
	};

	const removeWithUndo = (sectionId: string) => {
		const { draft } = session.get();
		const sections = draft.sections ?? [];
		const index = sections.findIndex((section) => section.id === sectionId);
		const section = sections[index];
		if (!section) return;
		const around = parentSection(draft, sectionId)?.id;
		session.edit((current) => removeSection(current, sectionId));
		session.select(null);
		toast.info(`Removed the Section ${sectionName(section)}. Its nodes stay.`, {
			action: {
				label: "Undo",
				onClick: () =>
					session.edit((current) =>
						restoreSection(current, section, index, around),
					),
			},
		});
	};

	const applySubflow = (sectionId: string, made: SubflowMade) => {
		const before = session.get().draft;
		session.edit(made.caller);
		session.select({ kind: "node", id: made.callNode });
		toast.success(
			`Made the Subflow "${made.name}". Save this flow to keep the change.`,
			{
				description: "Press i to open it.",
				action: {
					label: "Undo",
					onClick: () => {
						const back = undoSubflow(session.get().draft, made, before);
						if (back === null) {
							toast.error(
								"Could not undo. You changed this flow after you made the Subflow.",
							);
							return;
						}
						session.edit(back);
						session.select({ kind: "section", id: sectionId });
						toast.info(
							`The Section is back. The flow "${made.name}" stays in the project.`,
						);
					},
				},
			},
		);
	};

	return { makeSection, removeWithUndo, applySubflow };
}

export function undoSubflow(
	current: Flow,
	made: Pick<SubflowMade, "caller">,
	before: Flow,
): Flow | null {
	return current === made.caller ? before : null;
}

export function restoreSection(
	flow: Flow,
	section: FlowSection,
	index: number,
	around?: string,
): Flow {
	const sections = flow.sections ?? [];
	if (sections.some((other) => other.id === section.id)) return flow;
	const parent = sections.find((other) => other.id === around);
	const known = new Set(flow.nodes.map((node) => node.id));
	const others = sections.filter((other) => other !== parent);
	const taken = new Set(others.flatMap((other) => other.nodes));
	const held = new Set(others.flatMap((other) => other.sections ?? []));
	const nodes = section.nodes.filter((id) => known.has(id) && !taken.has(id));
	const inner = (section.sections ?? []).filter(
		(id) => !held.has(id) && sections.some((other) => other.id === id),
	);
	if (nodes.length === 0 && inner.length === 0) return flow;
	const back: FlowSection = { ...section, nodes };
	if (section.sections) {
		if (inner.length > 0) back.sections = inner;
		else delete back.sections;
	}
	const mine = new Set([...nodes, ...inner]);
	const rest = sections.map((other) => {
		if (other !== parent) return other;
		const { sections: kids = [], ...fields } = other;
		const kept = [...kids.filter((id) => !mine.has(id)), section.id];
		return {
			...fields,
			nodes: other.nodes.filter((id) => !mine.has(id)),
			sections: kept,
		};
	});
	const at = Math.min(index, rest.length);
	return {
		...flow,
		sections: [...rest.slice(0, at), back, ...rest.slice(at)],
	};
}
