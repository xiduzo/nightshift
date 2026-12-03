import { useQuery } from "@tanstack/react-query";
import { gradeOfModel, MODEL_SIZE_LABELS, modelSizeOf } from "@/shared/energy";
import { settingsQueries } from "../queries";

export function ModelEnergyLine({
	model,
	harnessLabel,
}: {
	model: string;
	harnessLabel: string;
}) {
	const values = useQuery({
		...settingsQueries.get(),
		staleTime: 60_000,
		meta: { quietErrors: true },
	}).data?.values;
	if (!values || model.trim() === "") return null;
	const { size } = modelSizeOf(model, values.modelSizes);
	const graded = gradeOfModel(model, values.energyFigures, values.modelSizes);
	return (
		<span className="block">
			{size === null || !graded
				? `Energy: this model has no size, so its energy is not known. Set its size on the ${harnessLabel} page.`
				: `Energy: ${MODEL_SIZE_LABELS[size]}, grade ${graded.grade}, ≈ ${graded.wh} Wh per 1,000 output tokens. Change the size on the ${harnessLabel} page.`}
		</span>
	);
}
