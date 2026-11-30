import type { GateChoice, OpenGate } from "../inbox";

export type BackgroundItem = { text: string; source: string | null };

export type BriefView = {
	situation: { text: string; byModel: boolean } | null;
	background: { items: BackgroundItem[]; byModel: boolean } | null;
	recommendation: {
		option: string | null;
		reason: string | null;
		byModel: boolean;
	} | null;
	impactsByModel: boolean;
};

function filled(text: string | null | undefined): string | null {
	const trimmed = text?.trim() ?? "";
	return trimmed === "" ? null : trimmed;
}

export function briefView(gate: {
	brief?: OpenGate["brief"];
	choices: readonly Pick<GateChoice, "impact">[];
}): BriefView {
	const brief = gate.brief;
	const byModel = new Set(brief?.byModel ?? []);
	const situation = filled(brief?.situation);
	const items = (brief?.background ?? []).flatMap((item) => {
		const text = filled(item.text);
		return text ? [{ text, source: filled(item.source) }] : [];
	});
	const option = filled(brief?.recommendation?.option);
	const reason = filled(brief?.recommendation?.reason);
	return {
		situation: situation
			? { text: situation, byModel: byModel.has("situation") }
			: null,
		background:
			items.length > 0 ? { items, byModel: byModel.has("background") } : null,
		recommendation:
			option || reason
				? { option, reason, byModel: byModel.has("recommendation") }
				: null,
		impactsByModel:
			byModel.has("impacts") &&
			gate.choices.some((choice) => filled(choice.impact) !== null),
	};
}

export function choiceLine(
	choice: Pick<GateChoice, "impact" | "description">,
): string | null {
	return filled(choice.impact) ?? filled(choice.description);
}

export const WRITTEN_BY_NIGHT_SHIFT = "Written by Night Shift";
