import type { RunDetail } from "@/shared/api";
import { ValueItem } from "../variables";

export function keptNow(
	run: Pick<RunDetail, "flow" | "variables">,
): { name: string; value: unknown }[] {
	const names = (run.flow.variables ?? [])
		.filter((variable) => variable.keep !== undefined)
		.map((variable) => variable.name);
	return names.map((name) => {
		const last = run.variables
			.filter((change) => change.scope === null && change.name === name)
			.at(-1);
		return { name, value: last?.value ?? null };
	});
}

export function KeptValues({ run }: { run: RunDetail }) {
	return keptNow(run).map((one) => (
		<ValueItem
			key={one.name}
			name={one.name}
			value={one.value}
			aside={run.flowName ?? undefined}
		/>
	));
}
