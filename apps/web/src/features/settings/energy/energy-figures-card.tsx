import { figureOfModel } from "@nightshift/flows";
import { Badge } from "@nightshift/ui/components/badge";
import { Button } from "@nightshift/ui/components/button";
import { Input } from "@nightshift/ui/components/input";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@nightshift/ui/components/table";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { profileQueries } from "@/features/agents";
import type { SettingsView } from "@/shared/api";
import { toastFailure } from "@/shared/failure";
import { PageSection } from "@/shared/page";
import { useSaveSettings } from "../form";

type Figures = SettingsView["values"]["energyFigures"];
type FigureKey = keyof Figures;

const ROWS: readonly {
	key: FigureKey;
	label: string;
	examples: string;
	studies: string;
	unit: string;
}[] = [
	{
		key: "large",
		label: "Large",
		examples: "Opus, GPT-5, Gemini Pro",
		studies: "0.5 – 4",
		unit: "Wh per 1,000 output tokens",
	},
	{
		key: "mid",
		label: "Mid-size",
		examples: "Sonnet, GPT-4o, Mistral",
		studies: "0.1 – 2",
		unit: "Wh per 1,000 output tokens",
	},
	{
		key: "small",
		label: "Small",
		examples: "Haiku, mini, Flash",
		studies: "0.05 – 0.5",
		unit: "Wh per 1,000 output tokens",
	},
	{
		key: "input",
		label: "An input token",
		examples: "Counts as this part of an output token",
		studies: "0.05",
		unit: "of an output token",
	},
	{
		key: "cached",
		label: "A cached input token",
		examples: "Counts as this part of an output token",
		studies: "0.01",
		unit: "of an output token",
	},
];

function textsOf(figures: Figures): Record<FigureKey, string> {
	return {
		large: String(figures.large),
		mid: String(figures.mid),
		small: String(figures.small),
		input: String(figures.input),
		cached: String(figures.cached),
	};
}

export function EnergyFiguresCard({ data }: { data: SettingsView }) {
	const saved = data.fields.energyFigures?.source === "saved";
	const figures = data.values.energyFigures;
	const [texts, setTexts] = useState(() => textsOf(figures));
	const [watts, setWatts] = useState(() => String(data.values.cpuWatts));
	const wattsValue = Number(watts);
	const wattsInvalid =
		watts.trim() === "" ||
		!Number.isFinite(wattsValue) ||
		wattsValue <= 0 ||
		wattsValue > 500;
	const save = useSaveSettings();
	const agents = useQuery({
		...profileQueries.agents(),
		meta: { quietErrors: true },
	}).data;
	const figureOf = (model: string) =>
		figureOfModel(model, data.values.modelSizes)?.figure;
	const agentsOf = (key: FigureKey) =>
		(agents ?? []).filter((agent) => figureOf(agent.model) === key);
	const ownFigures = (agents ?? []).flatMap((agent) => {
		const own = figureOf(agent.model);
		return typeof own === "number" ? [{ name: agent.name, own }] : [];
	});
	const parsed = Object.fromEntries(
		ROWS.map(({ key }) => [key, Number(texts[key])]),
	) as Figures;
	const invalid = ROWS.filter(({ key }) => {
		const value = parsed[key];
		const ratio = key === "input" || key === "cached";
		return (
			texts[key].trim() === "" ||
			!Number.isFinite(value) ||
			(ratio ? value < 0 || value > 1 : value <= 0 || value > 100)
		);
	});
	const changed = ROWS.some(({ key }) => parsed[key] !== figures[key]);

	return (
		<PageSection
			title="Figures of an energy estimate"
			description="Night Shift estimates the energy of a step from its tokens and the size of its model. Change a figure when you know a better one. The history changes with it."
		>
			<div className="flex flex-col gap-3">
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>Size</TableHead>
							<TableHead className="w-32">Figure</TableHead>
							<TableHead>Studies say</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{ROWS.map((row) => (
							<TableRow key={row.key}>
								<TableCell>
									<span className="flex flex-col gap-0.5">
										<span className="font-medium">{row.label}</span>
										<span className="text-xs text-muted-foreground">
											{row.examples}
										</span>
										{agentsOf(row.key).length > 0 ? (
											<span className="flex flex-wrap gap-1 pt-1">
												{agentsOf(row.key).map((agent) => (
													<Badge
														key={agent.name}
														variant="secondary"
														className="font-mono"
													>
														{agent.name}
													</Badge>
												))}
											</span>
										) : null}
									</span>
								</TableCell>
								<TableCell>
									<Input
										inputMode="decimal"
										value={texts[row.key]}
										aria-label={`${row.label}, ${row.unit}`}
										aria-invalid={invalid.includes(row) || undefined}
										className="w-24 font-mono tabular-nums"
										onChange={(event) =>
											setTexts({ ...texts, [row.key]: event.target.value })
										}
									/>
								</TableCell>
								<TableCell className="text-xs text-muted-foreground tabular-nums">
									{row.studies} {row.unit}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
				{ownFigures.length > 0 ? (
					<div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
						<span className="pr-1">With an own figure:</span>
						{ownFigures.map((agent) => (
							<Badge key={agent.name} variant="secondary" className="font-mono">
								{agent.name} · {agent.own} Wh
							</Badge>
						))}
					</div>
				) : null}
				<div className="flex flex-wrap items-center gap-2 border-t pt-3">
					<span className="flex min-w-0 flex-1 flex-col gap-0.5">
						<span className="text-sm font-medium">A busy CPU core</span>
						<span className="text-xs text-muted-foreground">
							Watts. Night Shift uses it for the work of this computer when the
							computer does not count energy itself, as on Linux. A Mac counts
							it.
						</span>
					</span>
					<Input
						inputMode="decimal"
						value={watts}
						aria-label="Watts of a busy CPU core"
						aria-invalid={wattsInvalid || undefined}
						className="w-24 font-mono tabular-nums"
						onChange={(event) => setWatts(event.target.value)}
					/>
					<Button
						variant="outline"
						size="sm"
						disabled={
							wattsInvalid ||
							wattsValue === data.values.cpuWatts ||
							save.isPending
						}
						onClick={() =>
							save.mutate(
								{ cpuWatts: wattsValue },
								{
									onSuccess: () => toast.success("Saved"),
									onError: toastFailure("Not saved"),
								},
							)
						}
					>
						Save
					</Button>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					{saved ? <Badge variant="outline">Your figures</Badge> : null}
					<span className="flex-1 text-xs text-muted-foreground">
						{invalid.length > 0
							? `Check ${invalid.map((row) => row.label).join(", ")}. A size takes more than 0, a token part 0 to 1.`
							: "A model that matches no size has no estimate. Set the size of a model, or its own figure, on the page of its harness."}
					</span>
					{saved ? (
						<Button
							variant="ghost"
							size="sm"
							disabled={save.isPending}
							onClick={() =>
								save.mutate(
									{ energyFigures: null },
									{
										onSuccess: (view) => {
											setTexts(textsOf(view.values.energyFigures));
											toast.success("The published figures are back");
										},
										onError: toastFailure("Not reset"),
									},
								)
							}
						>
							Reset to the published figures
						</Button>
					) : null}
					<Button
						size="sm"
						disabled={!changed || invalid.length > 0 || save.isPending}
						onClick={() =>
							save.mutate(
								{ energyFigures: parsed },
								{
									onSuccess: () => toast.success("Figures saved"),
									onError: toastFailure("Not saved"),
								},
							)
						}
					>
						Save figures
					</Button>
				</div>
			</div>
		</PageSection>
	);
}
