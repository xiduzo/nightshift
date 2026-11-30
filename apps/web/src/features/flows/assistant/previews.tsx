import {
	type FlowInputDef,
	type FlowVariableDef,
	type NamedChange,
	type NodeOption,
	type OutcomeChange,
	type OutputFieldChange,
	outputChanges,
	type SuggestionChange,
	type VariableWrite,
	type WriteChange,
} from "@nightshift/flows";
import { Alert, AlertDescription } from "@nightshift/ui/components/alert";
import { Badge } from "@nightshift/ui/components/badge";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { cn } from "@nightshift/ui/lib/utils";
import { CircleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { lineDiff, templateParts } from "./line-diff";

const CHANGE_BADGE: Record<
	Exclude<SuggestionChange, "same">,
	{ label: string; variant: "default" | "outline" | "destructive" }
> = {
	new: { label: "New", variant: "default" },
	changed: { label: "Changed", variant: "outline" },
	removed: { label: "Removed", variant: "destructive" },
};

function ChangeBadge({ change }: { change: SuggestionChange }) {
	if (change === "same") {
		return <span className="text-xs text-muted-foreground">Same</span>;
	}
	const { label, variant } = CHANGE_BADGE[change];
	return <Badge variant={variant}>{label}</Badge>;
}

function TemplateLine({ text }: { text: string }) {
	return (
		<>
			{templateParts(text).map((part, index) =>
				part.ref ? (
					<span
						key={index}
						className="rounded-sm bg-primary/10 font-medium text-primary"
					>
						{part.text}
					</span>
				) : (
					<span key={index}>{part.text}</span>
				),
			)}
		</>
	);
}

export function PromptPreview({
	before,
	after,
	part,
}: {
	before: string;
	after: string;
	part: boolean;
}) {
	return (
		<TextPreview
			label={part ? "The selected part becomes" : "The prompt becomes"}
			before={before}
			after={after}
		/>
	);
}

export function TextPreview({
	label,
	before,
	after,
}: {
	label: string;
	before: string;
	after: string;
}) {
	const lines = lineDiff(before, after);
	return (
		<div className="flex flex-col gap-1.5">
			<p className="text-xs font-medium">{label}</p>
			<pre className="max-h-72 overflow-auto rounded-md border bg-muted/40 py-1.5 font-mono text-xs leading-relaxed">
				{lines.map((line, index) => (
					<div
						key={index}
						className={cn(
							"px-2 break-words whitespace-pre-wrap",
							line.kind === "added" && "bg-status-finished/10 text-foreground",
							line.kind === "removed" &&
								"bg-destructive/10 text-muted-foreground line-through",
						)}
					>
						<span
							aria-hidden="true"
							className="mr-2 text-muted-foreground select-none"
						>
							{line.kind === "added"
								? "+"
								: line.kind === "removed"
									? "−"
									: " "}
						</span>
						<span className="sr-only">
							{line.kind === "added"
								? "Added: "
								: line.kind === "removed"
									? "Removed: "
									: ""}
						</span>
						<TemplateLine text={line.text} />
					</div>
				))}
			</pre>
		</div>
	);
}

export function OutputPreview({
	before,
	after,
}: {
	before: Record<string, unknown> | undefined;
	after: Record<string, unknown>;
}) {
	const fields = outputChanges(before, after);
	if (fields.length === 0) {
		return (
			<p className="text-xs text-muted-foreground">
				No fields: the data is a {String(after.type ?? "value")}. Apply to see
				it under JSON.
			</p>
		);
	}
	return (
		<ItemGroup className="gap-1">
			{fields.map((field) => (
				<FieldRow key={`${field.change}-${field.name}`} field={field} />
			))}
		</ItemGroup>
	);
}

function FieldRow({ field }: { field: OutputFieldChange }) {
	return (
		<Item
			variant="outline"
			size="xs"
			className={cn(field.change === "removed" && "opacity-70")}
		>
			<ItemContent className="min-w-0">
				<ItemTitle
					className={cn(
						"font-mono text-xs",
						field.change === "removed" && "line-through",
					)}
				>
					{field.name}
					<span className="font-sans font-normal text-muted-foreground">
						{field.type}
						{field.required ? "" : ", optional"}
					</span>
				</ItemTitle>
				{field.description ? (
					<ItemDescription className="text-xs">
						{field.description}
					</ItemDescription>
				) : null}
			</ItemContent>
			<ItemActions>
				<ChangeBadge change={field.change} />
			</ItemActions>
		</Item>
	);
}

function writeText(write: VariableWrite): string {
	return write.expression !== undefined
		? write.expression
		: (write.value ?? "");
}

export function SetPreview({
	writes,
	variables,
}: {
	writes: readonly WriteChange[];
	variables: readonly FlowVariableDef[];
}) {
	return (
		<div className="flex flex-col gap-3">
			{writes.length === 0 ? (
				<p className="text-xs text-muted-foreground">
					This step sets no variables.
				</p>
			) : (
				<ItemGroup className="gap-1">
					{writes.map(({ write, change }, index) => (
						<Item
							key={index}
							variant="outline"
							size="xs"
							className={cn(change === "removed" && "opacity-70")}
						>
							<ItemContent className="min-w-0">
								<ItemTitle
									className={cn(
										"font-mono text-xs",
										change === "removed" && "line-through",
									)}
								>
									{write.variable}
									{write.on && write.on.length > 0 ? (
										<span className="font-sans font-normal text-muted-foreground">
											on {write.on.join(", ")}
										</span>
									) : null}
								</ItemTitle>
								<ItemDescription className="font-mono text-xs break-all">
									{write.expression !== undefined ? (
										writeText(write)
									) : (
										<TemplateLine text={writeText(write)} />
									)}
								</ItemDescription>
							</ItemContent>
							<ItemActions>
								<ChangeBadge change={change} />
							</ItemActions>
						</Item>
					))}
				</ItemGroup>
			)}
			{variables.length > 0 ? (
				<div className="flex flex-col gap-1.5">
					<p className="text-xs font-medium">The flow gets these variables</p>
					<ItemGroup className="gap-1">
						{variables.map((variable) => (
							<Item key={variable.name} variant="outline" size="xs">
								<ItemContent className="min-w-0">
									<ItemTitle className="font-mono text-xs">
										{variable.name}
										<span className="font-sans font-normal text-muted-foreground">
											{variable.type}
										</span>
									</ItemTitle>
									{variable.description ? (
										<ItemDescription className="text-xs">
											{variable.description}
										</ItemDescription>
									) : null}
								</ItemContent>
								<ItemActions>
									<ChangeBadge change="new" />
								</ItemActions>
							</Item>
						))}
					</ItemGroup>
				</div>
			) : null}
		</div>
	);
}

type ChangeRow = {
	key: string;
	title: string;
	meta?: string;
	description?: ReactNode;
	code?: boolean;
	change: SuggestionChange;
};

function ChangeList({
	rows,
	empty,
}: {
	rows: readonly ChangeRow[];
	empty: string;
}) {
	if (rows.length === 0) {
		return <p className="text-xs text-muted-foreground">{empty}</p>;
	}
	return (
		<ItemGroup className="gap-1">
			{rows.map((row) => (
				<Item
					key={`${row.change}-${row.key}`}
					variant="outline"
					size="xs"
					className={cn(row.change === "removed" && "opacity-70")}
				>
					<ItemContent className="min-w-0">
						<ItemTitle
							className={cn(
								"font-mono text-xs",
								row.change === "removed" && "line-through",
							)}
						>
							{row.title}
							{row.meta ? (
								<span className="font-sans font-normal text-muted-foreground">
									{row.meta}
								</span>
							) : null}
						</ItemTitle>
						{row.description ? (
							<ItemDescription
								className={cn("text-xs", row.code && "font-mono break-all")}
							>
								{row.description}
							</ItemDescription>
						) : null}
					</ItemContent>
					<ItemActions>
						<ChangeBadge change={row.change} />
					</ItemActions>
				</Item>
			))}
		</ItemGroup>
	);
}

export function OutcomesPreview({
	outcomes,
	droppedEdges,
	noun,
}: {
	outcomes: readonly OutcomeChange[];
	droppedEdges: number;
	noun: string;
}) {
	return (
		<div className="flex flex-col gap-3">
			<ChangeList
				empty={`No ${noun}s.`}
				rows={outcomes.map(({ outcome, change, from }) => ({
					key: outcome.name,
					title: outcome.name,
					meta: from ? `was ${from}` : undefined,
					description: outcome.description,
					change,
				}))}
			/>
			{droppedEdges > 0 ? (
				<Alert>
					<CircleAlertIcon />
					<AlertDescription>
						{droppedEdges === 1
							? `Apply removes 1 edge of a removed ${noun}.`
							: `Apply removes ${droppedEdges} edges of the removed ${noun}s.`}{" "}
						Undo brings them back.
					</AlertDescription>
				</Alert>
			) : null}
		</div>
	);
}

export function RulesPreview({
	rows,
}: {
	rows: readonly NamedChange<NodeOption>[];
}) {
	return (
		<ChangeList
			empty="This node has no options."
			rows={rows.map(({ name, item, change }) => ({
				key: name,
				title: name,
				description: item.when ?? "Picked when no rule holds.",
				code: item.when !== undefined,
				change,
			}))}
		/>
	);
}

export function ArgumentsPreview({
	rows,
}: {
	rows: readonly NamedChange<[string, string]>[];
}) {
	return (
		<ChangeList
			empty="The call takes no arguments."
			rows={rows.map(({ name, item, change }) => ({
				key: name,
				title: name,
				description: <TemplateLine text={item[1]} />,
				code: true,
				change,
			}))}
		/>
	);
}

export function InputsPreview({
	rows,
}: {
	rows: readonly NamedChange<FlowInputDef>[];
}) {
	return (
		<ChangeList
			empty="The flow takes no inputs."
			rows={rows.map(({ name, item, change }) => ({
				key: name,
				title: name,
				meta: `${item.type}${item.required ? ", required" : ""}`,
				description: item.description,
				change,
			}))}
		/>
	);
}
