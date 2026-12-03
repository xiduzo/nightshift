type Named = { name: string; label?: string };

function names(inputs: readonly Named[]): string {
	return inputs.map((input) => input.label || input.name).join(", ");
}

export function formProblem(form: {
	noFlow: boolean;
	whenProblem: string | null;
	missing: readonly Named[];
	badInputs: readonly Named[];
	stopInvalid: boolean;
}): string | null {
	if (form.noFlow) return "Choose a flow.";
	if (form.whenProblem !== null) return form.whenProblem;
	if (form.missing.length > 0) return `Fill in ${names(form.missing)}.`;
	if (form.badInputs.length > 0) {
		return `Check the format of ${names(form.badInputs)}.`;
	}
	return form.stopInvalid ? "Enter a stop time, for example 07:00." : null;
}
