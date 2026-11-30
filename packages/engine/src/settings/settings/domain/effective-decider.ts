import type { DeciderName } from "@nightshift/flows";
import type { SettingsView } from "./setting-fields";

export function effectiveDecider(
	view: Pick<SettingsView, "values" | "fields">,
	typesafeKey: boolean,
): DeciderName {
	if (view.fields.decisionDecider.source !== "default") {
		return view.values.decisionDecider;
	}
	return typesafeKey ? "typesafe" : "ollama";
}

export function withEffectiveDecider(
	view: SettingsView,
	typesafeKey: boolean,
): SettingsView {
	const decider = effectiveDecider(view, typesafeKey);
	if (view.fields.decisionDecider.source !== "default") return view;
	return {
		values: { ...view.values, decisionDecider: decider },
		fields: {
			...view.fields,
			decisionDecider: { ...view.fields.decisionDecider, default: decider },
		},
	};
}
