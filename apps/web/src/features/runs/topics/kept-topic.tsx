import type { RunDetail, StepSummary } from "@/shared/api";
import { formatTime } from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { SetBy, ValueRow } from "../variables";

type KeptValue = {
	name: string;
	value: unknown;
	change: RunDetail["variables"][number] | null;
};

export function keptNow(
	run: Pick<RunDetail, "flow" | "variables">,
): KeptValue[] {
	const names = (run.flow.variables ?? [])
		.filter((variable) => variable.keep !== undefined)
		.map((variable) => variable.name);
	return names.map((name) => {
		const last =
			run.variables
				.filter((change) => change.scope === null && change.name === name)
				.at(-1) ?? null;
		return { name, value: last?.value ?? null, change: last };
	});
}

export function KeptValues({
	run,
	steps,
	onShowStep,
}: {
	run: RunDetail;
	steps: StepSummary[];
	onShowStep: (stepId: string) => void;
}) {
	return keptNow(run).map(({ name, value, change }) => (
		<ValueRow
			key={name}
			name={name}
			value={value}
			aside={
				change === null ? (
					"no value yet"
				) : change.stepId === null ? (
					"kept from an earlier run"
				) : (
					<>
						<SetBy change={change} steps={steps} onShowStep={onShowStep} />
						<LocalTime at={change.at}>· {formatTime(change.at)}</LocalTime>
					</>
				)
			}
		/>
	));
}
