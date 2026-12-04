import { energyOfModel, figureOfModel } from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import { settingsQueries } from "../queries";
import { MODEL_SIZE_LABELS } from "./model-size-chip";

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
	const figure = figureOfModel(model, values.modelSizes)?.figure;
	const graded = energyOfModel(model, values.energyFigures, values.modelSizes);
	const kind =
		typeof figure === "number"
			? "Your own figure"
			: figure && MODEL_SIZE_LABELS[figure];
	return (
		<span className="block">
			{!kind || !graded
				? `Energy: this model has no size, so its energy is not known. Set its size on the ${harnessLabel} page.`
				: `Energy: ${kind}, grade ${graded.grade}, ≈ ${graded.wh} Wh per 1,000 output tokens. Change it on the ${harnessLabel} page.`}
		</span>
	);
}
