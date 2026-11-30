import {
	type CommandNode,
	type ToolNode,
	type WebRequestNode,
	withOutputSchema,
} from "@nightshift/flows";
import { Badge } from "@nightshift/ui/components/badge";
import { useId } from "react";
import { InspectorSection } from "../form";
import { OutputSchemaField } from "./output-schema-field";

export function DataShapeSection<
	T extends CommandNode | ToolNode | WebRequestNode,
>({
	node,
	onChange,
	label = "Data shape",
}: {
	node: T;
	onChange: (change: (node: T) => T) => void;
	label?: string;
}) {
	const id = useId();
	const inferred = node.outputInferred === true;
	return (
		<InspectorSection
			title="Output"
			tab="results"
			defaultOpen={node.output !== undefined}
			aside={
				node.output !== undefined ? (
					<Badge variant={inferred ? "outline" : "secondary"}>
						{inferred ? "inferred" : "shape"}
					</Badge>
				) : null
			}
		>
			<OutputSchemaField
				id={`${id}-output`}
				nodeId={node.id}
				label={label}
				output={node.output}
				assist
				description="Leave it empty, and Night Shift takes it from the first run. A shape you set fails the step when the data does not fit."
				inferred={inferred}
				onConfirm={() =>
					onChange((current) => withOutputSchema(current, current.output))
				}
				onChange={(output) =>
					onChange((current) => withOutputSchema(current, output))
				}
			/>
		</InspectorSection>
	);
}
