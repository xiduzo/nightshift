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
	const { size, own } = modelSizeOf(model, values.modelSizes);
	const graded = gradeOfModel(model, values.energyFigures, values.modelSizes);
	const kind =
		own !== null ? "Your own figure" : size && MODEL_SIZE_LABELS[size];
	return (
		<span className="block">
			{!kind || !graded
				? `Energy: this model has no size, so its energy is not known. Set its size on the ${harnessLabel} page.`
				: `Energy: ${kind}, grade ${graded.grade}, ≈ ${graded.wh} Wh per 1,000 output tokens. Change it on the ${harnessLabel} page.`}
		</span>
	);
}
