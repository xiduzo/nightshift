import { Badge } from "@nightshift/ui/components/badge";
import { Button } from "@nightshift/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { ScrollArea } from "@nightshift/ui/components/scroll-area";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@nightshift/ui/components/sheet";
import { cn } from "@nightshift/ui/lib/utils";
import { HistoryIcon, VariableIcon } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";

import type { RunDetail, StepSummary } from "@/shared/api";
import { JsonBlock } from "@/shared/code";
import { formatTime } from "@/shared/format";
import { LocalTime } from "@/shared/time";
import {
	previewValue,
	scopeLabel,
	type VariableChange,
	type VariableGroup,
	type VariableRow,
	variableGroups,
} from "./variable-groups";

export const TYPE_LABEL = {
	text: "text",
	number: "number",
	boolean: "yes or no",
	json: "JSON",
} as const;

export function RunVariables({
	run,
	steps,
	onShowStep,
	seen = null,
	className,
}: {
	run: RunDetail;
	steps: StepSummary[];
	onShowStep: (stepId: string) => void;
	seen?: number | null;
	className?: string;
}) {
	const groups = useMemo(() => variableGroups(run, steps), [run, steps]);
	const [open, setOpen] = useState<{ key: string; name: string } | null>(null);
	if (groups.length === 0) {
		return (
			<Empty>
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<VariableIcon />
					</EmptyMedia>
					<EmptyTitle>No variables</EmptyTitle>
					<EmptyDescription>
						Variables keep values while a flow runs. This flow has none.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}
	const openGroup = open
		? groups.find((group) => group.key === open.key)
		: undefined;
	const openRow = openGroup?.rows.find((row) => row.name === open?.name);

	const showStep = (stepId: string) => {
		setOpen(null);
		onShowStep(stepId);
	};

	return (
		<>
			<div className={cn("flex flex-col gap-4 p-3", className)}>
				{groups.map((group) => (
					<VariableTable
						key={group.key}
						run={run}
						steps={steps}
						group={group}
						titled={groups.length > 1}
						seen={seen}
						onOpen={(name) => setOpen({ key: group.key, name })}
						onShowStep={onShowStep}
					/>
				))}
			</div>
			<Sheet
				open={openRow !== undefined}
				onOpenChange={(next) => {
					if (!next) setOpen(null);
				}}
			>
				<SheetContent>
					{openRow ? (
						<VariableHistory
							row={openRow}
							steps={steps}
							onShowStep={showStep}
						/>
					) : null}
				</SheetContent>
			</Sheet>
		</>
	);
}

function VariableTable({
	run,
	steps,
	group,
	titled,
	seen,
	onOpen,
	onShowStep,
}: {
	run: RunDetail;
	steps: StepSummary[];
	group: VariableGroup;
	titled: boolean;
	seen: number | null;
	onOpen: (name: string) => void;
	onShowStep: (stepId: string) => void;
}) {
	const rows = [
		...group.rows.filter((row) => row.last.stepId !== null),
		...group.rows.filter((row) => row.last.stepId === null),
	];
	const title = group.scope ? (
		<ScopeTitle run={run} steps={steps} scope={group.scope} />
	) : (
		<span className="font-mono">{run.flowName ?? "This run"}</span>
	);
	return (
		<section className="flex flex-col gap-1.5">
			{titled ? (
				<h3 className="text-xs text-muted-foreground">{title}</h3>
			) : null}
			<ItemGroup className="gap-1.5">
				{rows.map((row) => {
					const fresh =
						seen !== null && row.last.stepId !== null && row.last.at > seen;
					return (
						<Item
							key={row.name}
							size="sm"
							variant={fresh ? "outline" : "default"}
							className={cn(
								"py-2",
								fresh && "border-status-running/30 bg-status-running/10",
							)}
						>
							<ItemContent className="min-w-0 gap-0.5">
								<ItemDescription className="flex items-center gap-2 font-mono text-xs">
									{row.name}
									{row.type ? (
										<Badge variant="outline">{TYPE_LABEL[row.type]}</Badge>
									) : null}
								</ItemDescription>
								<ItemTitle className="w-full min-w-0 font-mono text-sm font-normal break-all">
									<ValuePreview value={row.last.value} />
								</ItemTitle>
							</ItemContent>
							<ItemActions className="gap-1 text-xs">
								<span
									className={cn(
										"flex items-center gap-1",
										fresh ? "text-status-running" : "text-muted-foreground",
									)}
								>
									{row.last.stepId === null ? (
										row.last.kept ? (
											"kept from an earlier run"
										) : (
											"start value"
										)
									) : (
										<>
											<SetBy
												change={row.last}
												steps={steps}
												onShowStep={onShowStep}
											/>
											<LocalTime at={row.last.at}>
												· {formatTime(row.last.at)}
											</LocalTime>
										</>
									)}
								</span>
								<Button
									variant="ghost"
									size="icon-xs"
									aria-label={`Show every value of ${row.name}`}
									onClick={() => onOpen(row.name)}
								>
									<HistoryIcon aria-hidden="true" />
								</Button>
							</ItemActions>
						</Item>
					);
				})}
			</ItemGroup>
		</section>
	);
}

export function ScopeTitle({
	run,
	steps,
	scope,
}: {
	run: RunDetail;
	steps: StepSummary[];
	scope: NonNullable<VariableGroup["scope"]>;
}) {
	const label = scopeLabel(run, steps, scope);
	return (
		<>
			<span className="font-mono">{label.nodeId}</span>
			{label.item ? <> · {label.item}</> : null}
			{label.flow ? <span className="font-mono"> · {label.flow}</span> : null}
		</>
	);
}

export function ValueItem({
	name,
	type,
	value,
	aside,
}: {
	name: ReactNode;
	type?: string | undefined;
	value: unknown;
	aside?: ReactNode;
}) {
	return (
		<Item size="xs" variant="muted">
			<ItemContent className="min-w-0">
				<ItemTitle className="w-full min-w-0 text-xs">
					<span className="min-w-0 truncate font-mono">{name}</span>
					{type ? <Badge variant="outline">{type}</Badge> : null}
					{aside ? (
						<span className="ml-auto shrink-0 font-normal text-muted-foreground">
							{aside}
						</span>
					) : null}
				</ItemTitle>
				<ItemDescription className="font-mono text-xs break-all">
					<ValuePreview value={value} />
				</ItemDescription>
			</ItemContent>
		</Item>
	);
}

export function ValuePreview({ value }: { value: unknown }) {
	if (value === null || value === undefined) {
		return <span className="text-muted-foreground">No value</span>;
	}
	return <span title={previewValue(value, 400)}>{previewValue(value)}</span>;
}

export function SetBy({
	change,
	steps,
	onShowStep,
}: {
	change: Pick<VariableChange, "stepId" | "kept">;
	steps: StepSummary[];
	onShowStep: (stepId: string) => void;
}) {
	if (change.stepId === null) {
		return (
			<span className="text-muted-foreground">
				{change.kept ? "Kept from an earlier run" : "Start value"}
			</span>
		);
	}
	const stepId = change.stepId;
	const step = steps.find((one) => one.id === stepId);
	return (
		<Button
			variant="link"
			size="xs"
			className="h-auto px-0"
			title="Show this step"
			onClick={() => onShowStep(stepId)}
		>
			<span className="font-mono">{step?.nodeId ?? "step"}</span>
			{step && step.visit > 1 ? (
				<span className="text-muted-foreground">visit {step.visit}</span>
			) : null}
		</Button>
	);
}

function VariableHistory({
	row,
	steps,
	onShowStep,
}: {
	row: VariableRow;
	steps: StepSummary[];
	onShowStep: (stepId: string) => void;
}) {
	return (
		<>
			<SheetHeader>
				<SheetTitle className="font-mono">{row.name}</SheetTitle>
				<SheetDescription>
					{row.description ??
						"Every value this variable had in the run, oldest first."}
				</SheetDescription>
			</SheetHeader>
			<ScrollArea className="min-h-0 flex-1">
				<ItemGroup className="gap-2 px-4 pb-6">
					{row.history.map((change, index) => (
						<Item
							key={`${change.stepId ?? "start"}-${index}`}
							variant="outline"
							size="sm"
						>
							<ItemContent className="min-w-0 gap-2">
								<div className="flex items-center justify-between gap-2">
									<ItemTitle>
										<SetBy
											change={change}
											steps={steps}
											onShowStep={onShowStep}
										/>
									</ItemTitle>
									<ItemDescription>
										<LocalTime at={change.at}>
											{formatTime(change.at)}
										</LocalTime>
									</ItemDescription>
								</div>
								{change.value === null ? (
									<span className="text-xs text-muted-foreground">
										No value
									</span>
								) : (
									<JsonBlock value={change.value} />
								)}
							</ItemContent>
						</Item>
					))}
				</ItemGroup>
			</ScrollArea>
		</>
	);
}
