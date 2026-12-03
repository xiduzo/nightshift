import { ArchiveIcon } from "lucide-react";
import type { RunDetail } from "@/shared/api";
import { ValueItem } from "../variables";
import { Topic } from "./topic";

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

export function KeptTopic({ run }: { run: RunDetail }) {
	const kept = keptNow(run);
	if (kept.length === 0) return null;
	return (
		<Topic
			icon={ArchiveIcon}
			title="Kept for the next run"
			count={kept.length}
			defaultOpen={false}
			summary={kept.map((one) => one.name).join(" · ")}
		>
			{kept.map((one) => (
				<ValueItem
					key={one.name}
					name={one.name}
					value={one.value}
					aside={run.flowName ?? undefined}
				/>
			))}
		</Topic>
	);
}
