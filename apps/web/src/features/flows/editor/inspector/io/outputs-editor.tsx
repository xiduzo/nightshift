import {
	type Flow,
	type FlowOutputDef,
	outputFieldsByType,
	setOutputs,
	uniqueOutputName,
	type VariableType,
	variableTypeSchema,
} from "@nightshift/flows";
import { Button } from "@nightshift/ui/components/button";
import { Input } from "@nightshift/ui/components/input";
import { Item } from "@nightshift/ui/components/item";
import {
	NativeSelect,
	NativeSelectOption,
} from "@nightshift/ui/components/native-select";
import { PlusIcon } from "lucide-react";
import { useId, useState } from "react";
import { InferredShape, OutputSchemaField } from "../data-shape";
import { withOptional } from "../form";
import { TemplateField } from "../template";
import { type Change, move, NameInput, RowButtons } from "./io-rows";

const RESERVED_OUTPUTS: readonly string[] = outputFieldsByType.call;

const OUTPUT_TYPES: Record<VariableType, string> = {
	text: "text",
	number: "number",
	boolean: "yes or no",
	json: "json",
};

function withType(
	output: FlowOutputDef,
	type: VariableType | undefined,
	schema: Record<string, unknown> | undefined,
): FlowOutputDef {
	const { type: _, schema: __, inferred: ___, ...rest } = output;
	if (type === undefined) return rest;
	return type === "json" && schema !== undefined
		? { ...rest, type, schema }
		: { ...rest, type };
}

function confirmed(output: FlowOutputDef): FlowOutputDef {
	const { inferred: _, ...rest } = output;
	return rest;
}

export function OutputsEditor({
	flow,
	describedBy,
	onChange,
}: {
	flow: Flow;
	describedBy?: string;
	onChange: Change;
}) {
	const id = useId();
	const [focusIndex, setFocusIndex] = useState<number | null>(null);
	const outputs = flow.outputs;

	const update = (
		index: number,
		change: (output: FlowOutputDef) => FlowOutputDef,
	) =>
		onChange((current) =>
			setOutputs(
				current,
				current.outputs.map((output, at) =>
					at === index ? change(output) : output,
				),
			),
		);

	return (
		<div className="flex flex-col gap-2">
			{outputs.length > 0 ? (
				<ol className="flex flex-col gap-1.5" aria-describedby={describedBy}>
					{outputs.map((output, index) => {
						const rowId = `${id}-${index}`;
						const position = `output ${index + 1}`;
						return (
							<Item
								render={<li />}
								key={index}
								variant="outline"
								size="xs"
								className="flex-col items-stretch gap-1.5 bg-card"
							>
								<NameInput
									id={`${rowId}-name`}
									name={output.name}
									label={`Name of ${position}`}
									autoFocus={focusIndex === index}
									onCommit={(name) => {
										if (RESERVED_OUTPUTS.includes(name))
											return `The name ${name} is taken. Pick another name.`;
										if (
											outputs.some(
												(other, at) => at !== index && other.name === name,
											)
										)
											return `Another output is named ${name}.`;
										update(index, (current) => ({ ...current, name }));
										return null;
									}}
								>
									<div className="w-24 shrink-0">
										<NativeSelect
											id={`${rowId}-type`}
											size="sm"
											value={output.type ?? ""}
											aria-label={`Type of ${position}`}
											className="w-full font-mono text-xs"
											onChange={(event) => {
												const picked = event.target.value;
												update(index, (current) =>
													withType(
														current,
														picked === ""
															? undefined
															: (picked as VariableType),
														current.schema,
													),
												);
											}}
										>
											<NativeSelectOption value="">any</NativeSelectOption>
											{variableTypeSchema.options.map((type) => (
												<NativeSelectOption key={type} value={type}>
													{OUTPUT_TYPES[type]}
												</NativeSelectOption>
											))}
										</NativeSelect>
									</div>
									<RowButtons
										name={output.name}
										noun="output"
										index={index}
										count={outputs.length}
										onMove={(to) =>
											onChange((current) =>
												setOutputs(current, move(current.outputs, index, to)),
											)
										}
										onRemove={() =>
											onChange((current) =>
												setOutputs(
													current,
													current.outputs.filter((_, at) => at !== index),
												),
											)
										}
									/>
								</NameInput>
								<TemplateField
									id={`${rowId}-value`}
									label="Value"
									flow={flow}
									nodeId={null}
									value={output.value}
									multiline={false}
									placeholder="{{review.data}}"
									onChange={(value) =>
										update(index, (current) => ({ ...current, value }))
									}
								/>
								<Input
									id={`${rowId}-description`}
									value={output.description ?? ""}
									aria-label={`Description of ${position}`}
									placeholder="What it holds (optional)"
									className="h-8 text-xs"
									autoComplete="off"
									onChange={(event) => {
										const description = event.target.value;
										update(index, (current) =>
											withOptional(
												current,
												"description",
												description || undefined,
											),
										);
									}}
								/>
								{output.type === "json" ? (
									<OutputSchemaField
										id={`${rowId}-schema`}
										nodeId={output.name}
										reference={`call.${output.name}`}
										label="Shape"
										output={output.schema}
										description="The node that calls this flow reads its fields."
										inferred={output.inferred === true}
										onConfirm={() => update(index, confirmed)}
										onChange={(schema) =>
											update(index, (current) =>
												withType(current, "json", schema),
											)
										}
									/>
								) : output.type !== undefined && output.inferred ? (
									<InferredShape onConfirm={() => update(index, confirmed)} />
								) : null}
							</Item>
						);
					})}
				</ol>
			) : null}
			<Button
				variant="outline"
				size="sm"
				className="self-start"
				onClick={() => {
					setFocusIndex(outputs.length);
					onChange((current) =>
						setOutputs(current, [
							...current.outputs,
							{ name: uniqueOutputName(current, "result"), value: "" },
						]),
					);
				}}
			>
				<PlusIcon data-icon="inline-start" />
				Add output
			</Button>
		</div>
	);
}
