import { energyOfModel } from "@nightshift/flows";
import { cn } from "@nightshift/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { settingsQueries } from "@/features/settings";

export type Energy = NonNullable<ReturnType<typeof energyOfModel>>;

const TILE: Record<Energy["grade"], string> = {
	A: "bg-outcome-green",
	B: "bg-outcome-lime",
	C: "bg-outcome-amber",
	D: "bg-outcome-orange",
};

export function GradeTile({
	grade,
	className,
}: {
	grade: Energy["grade"];
	className?: string;
}) {
	return (
		<span
			role="img"
			aria-label={`Energy grade ${grade}`}
			title={`Energy grade ${grade}`}
			className={cn(
				"inline-flex size-4 shrink-0 items-center justify-center rounded-[4px] font-mono text-[10px] leading-none font-semibold text-black not-italic",
				TILE[grade],
				className,
			)}
		>
			{grade}
		</span>
	);
}

export function useEnergyOf(): (model: string | undefined) => Energy | null {
	const values = useQuery({
		...settingsQueries.get(),
		staleTime: 60_000,
		meta: { quietErrors: true },
	}).data?.values;
	return useCallback(
		(model) =>
			model && values
				? energyOfModel(model, values.energyFigures, values.modelSizes)
				: null,
		[values],
	);
}

export function energyWords(energy: Energy): string {
	return `≈ ${energy.wh} Wh per 1,000 tokens`;
}
