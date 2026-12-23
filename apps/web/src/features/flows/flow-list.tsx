import {
	type FlowOverview,
	flowOverviews,
	looseSchedules,
} from "@nightshift/client";
import { flowNameSchema, newFlow } from "@nightshift/flows";
import { Alert, AlertDescription } from "@nightshift/ui/components/alert";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@nightshift/ui/components/alert-dialog";
import { Button } from "@nightshift/ui/components/button";
import { Card, CardContent } from "@nightshift/ui/components/card";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@nightshift/ui/components/dialog";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import {
	Field,
	FieldDescription,
	FieldError,
	FieldLabel,
} from "@nightshift/ui/components/field";
import { Input } from "@nightshift/ui/components/input";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import { Spinner } from "@nightshift/ui/components/spinner";
import { replaceEqualDeep, useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
	CircleAlertIcon,
	PlusIcon,
	PowerOffIcon,
	WorkflowIcon,
} from "lucide-react";
import { useCallback, useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useMayChange } from "@/features/projects";
import { settingsQueries } from "@/features/settings";
import type { FlowListItem } from "@/shared/api";
import { toastFailure } from "@/shared/failure";
import { PageHeading } from "@/shared/page";

import { chatSearch } from "./chat";
import { FlowCard } from "./flow-card";
import { flowsSummary, useFlowFilter } from "./flow-filter";
import { FlowNotices } from "./flow-notices";
import { ImportFlowButton } from "./move";
import { flowHealthQueries, flowMutations, flowQueries } from "./queries";
import {
	FlowSchedulesSheet,
	IssueLines,
	scheduleQueries,
	useScheduleBoard,
} from "./schedules";
import { StartRunDialog } from "./start";

export function FlowList({ projectId }: { projectId: string }) {
	const mayChange = useMayChange();
	const flows = useQuery(flowQueries.list(projectId));
	const schedules = useQuery(scheduleQueries.listLive(projectId));
	const summary = useQuery(flowHealthQueries.summary({ projectId }));
	const kept = useRef<FlowOverview[] | undefined>(undefined);
	const flowList = flows.data;
	const scheduleList = schedules.data?.schedules;
	const healthRows = summary.data?.flowHealth?.rows;
	const overviews = useMemo(() => {
		kept.current = flowList
			? replaceEqualDeep(
					kept.current,
					flowOverviews(flowList, scheduleList ?? [], healthRows ?? []),
				)
			: undefined;
		return kept.current;
	}, [flowList, scheduleList, healthRows]);
	const filter = useFlowFilter(overviews);
	const loose =
		flows.data && schedules.data
			? looseSchedules(flows.data, schedules.data.schedules)
			: [];
	const [schedulesOf, setSchedulesOf] = useState<{
		name: string;
		open: boolean;
	} | null>(null);
	const board = useScheduleBoard(
		projectId,
		schedulesOf?.open === true || loose.length > 0,
	);
	const settings = useQuery(settingsQueries.get());
	const schedulerOff = settings.data ? !settings.data.values.scheduler : false;
	const schedulerLock = settings.data?.fields.scheduler.locked;
	const [creating, setCreating] = useState(false);
	const [toDelete, setToDelete] = useState<FlowListItem | null>(null);
	const [starting, setStarting] = useState<{
		name: string;
		open: boolean;
	} | null>(null);

	const run = useCallback(
		(name: string) => setStarting({ name, open: true }),
		[],
	);
	const showSchedules = useCallback(
		(name: string) => setSchedulesOf({ name, open: true }),
		[],
	);

	const removeFlow = useMutation(
		flowMutations.remove({
			onSuccess: (_, input) => {
				toast.success(`Deleted ${input.name}`);
				setToDelete(null);
			},
			onError: toastFailure("Could not delete"),
		}),
	);

	return (
		<section aria-labelledby="flows-heading" className="flex flex-col gap-4">
			<PageHeading
				id="flows-heading"
				title="Flows"
				description={
					overviews && overviews.length > 0
						? flowsSummary(overviews)
						: "Night Shift runs the steps of a flow for you."
				}
				actions={
					<>
						{overviews && overviews.length > 0 ? filter.search : null}
						<ImportFlowButton projectId={projectId} />
						<Button disabled={!mayChange} onClick={() => setCreating(true)}>
							<PlusIcon data-icon="inline-start" />
							New flow
						</Button>
					</>
				}
			/>

			<FlowNotices projectId={projectId} />

			{schedules.data && schedules.data.issues.length > 0 ? (
				<Alert>
					<CircleAlertIcon aria-hidden="true" />
					<AlertDescription>
						<IssueLines issues={schedules.data.issues} />
					</AlertDescription>
				</Alert>
			) : null}

			{schedulerOff && board.schedules.length > 0 ? (
				<Alert>
					<PowerOffIcon aria-hidden="true" />
					<AlertDescription>
						{schedulerLock ?? (
							<>
								Schedules are paused. No flow starts on its own. Turn them on in{" "}
								<Link to="/settings" className="underline underline-offset-4">
									Settings
								</Link>
								.
							</>
						)}
					</AlertDescription>
				</Alert>
			) : null}

			{flows.isLoading ? (
				<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
					<Skeleton className="h-64 w-full rounded-xl" />
					<Skeleton className="h-64 w-full rounded-xl" />
					<Skeleton className="hidden h-64 w-full rounded-xl xl:block" />
				</div>
			) : !overviews || overviews.length === 0 ? (
				<Card>
					<CardContent>
						<Empty>
							<EmptyHeader>
								<EmptyMedia variant="icon">
									<WorkflowIcon aria-hidden="true" />
								</EmptyMedia>
								<EmptyTitle>No flows yet</EmptyTitle>
								<EmptyDescription>
									{flows.error
										? flows.error.message
										: "A flow is the set of steps an agent follows. Create one, or import a flow file, to start."}
								</EmptyDescription>
							</EmptyHeader>
							<EmptyContent>
								<Button disabled={!mayChange} onClick={() => setCreating(true)}>
									<PlusIcon data-icon="inline-start" />
									New flow
								</Button>
							</EmptyContent>
						</Empty>
					</CardContent>
				</Card>
			) : filter.shown.length === 0 ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyTitle>No flows match</EmptyTitle>
						<EmptyDescription>Try another search.</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
					{filter.shown.map((overview) => (
						<FlowCard
							key={overview.flow.name}
							projectId={projectId}
							overview={overview}
							onRun={run}
							onSchedules={showSchedules}
							onDelete={setToDelete}
						/>
					))}
				</div>
			)}

			{loose.length > 0 ? (
				<section
					aria-labelledby="loose-schedules-heading"
					className="flex flex-col gap-3"
				>
					<div className="flex flex-col gap-1">
						<h2 id="loose-schedules-heading" className="text-sm font-medium">
							Schedules without a flow
						</h2>
						<p className="text-sm text-muted-foreground">
							These start no flow of this project. Change them, or remove them.
						</p>
					</div>
					<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
						{board.items(loose, (schedule) =>
							schedule.flow ? (
								<>
									Starts <span className="font-mono">{schedule.flow}</span>.
									This flow is not in the project.
								</>
							) : null,
						)}
					</div>
				</section>
			) : null}

			{schedulesOf ? (
				<FlowSchedulesSheet
					flowName={schedulesOf.name}
					open={schedulesOf.open}
					onOpenChange={(open) =>
						setSchedulesOf((current) => (current ? { ...current, open } : null))
					}
					schedules={
						overviews?.find(
							(overview) => overview.flow.name === schedulesOf.name,
						)?.schedules ?? []
					}
					board={board}
				/>
			) : null}
			{schedulesOf?.open ? null : board.dialogs}

			<NewFlowDialog
				open={creating}
				onOpenChange={setCreating}
				projectId={projectId}
				taken={flows.data?.map((flow) => flow.name) ?? []}
			/>

			{starting ? (
				<StartRunDialog
					open={starting.open}
					onOpenChange={(open) =>
						setStarting((current) => (current ? { ...current, open } : null))
					}
					projectId={projectId}
					flowName={starting.name}
					inputs={
						flows.data?.find((flow) => flow.name === starting.name)?.inputs ??
						[]
					}
				/>
			) : null}

			<AlertDialog
				open={toDelete !== null}
				onOpenChange={(open) => {
					if (!open) setToDelete(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Delete {toDelete?.name}?</AlertDialogTitle>
						<AlertDialogDescription>Its past runs stay.</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							disabled={removeFlow.isPending}
							onClick={() => {
								if (toDelete)
									removeFlow.mutate({ projectId, name: toDelete.name });
							}}
						>
							{removeFlow.isPending ? (
								<Spinner data-icon="inline-start" />
							) : null}
							{removeFlow.isPending ? "Deleting…" : "Delete flow"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</section>
	);
}

function NewFlowDialog({
	open,
	onOpenChange,
	projectId,
	taken,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	projectId: string;
	taken: string[];
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-md">
				{open ? <NewFlowForm projectId={projectId} taken={taken} /> : null}
			</DialogContent>
		</Dialog>
	);
}

function NewFlowForm({
	projectId,
	taken,
}: {
	projectId: string;
	taken: string[];
}) {
	const id = useId();
	const navigate = useNavigate();
	const [name, setName] = useState("");

	const trimmed = name.trim();
	const parsed = flowNameSchema.safeParse(trimmed);
	const error =
		trimmed === ""
			? null
			: !parsed.success
				? (parsed.error.issues[0]?.message ?? "Not a valid name.")
				: taken.includes(trimmed)
					? "A flow with this name exists."
					: null;

	const createFlow = useMutation(
		flowMutations.save({
			onSuccess: (_, input) => {
				void navigate({
					to: "/projects/$projectId/flows/$name",
					params: { projectId, name: input.name },
					search: { chat: chatSearch({ kind: "open" }) },
				});
			},
		}),
	);

	const settings = useQuery(settingsQueries.get());
	const canCreate = trimmed !== "" && error === null && !createFlow.isPending;
	const problem = error ?? createFlow.error?.message ?? null;

	return (
		<form
			className="contents"
			onSubmit={(event) => {
				event.preventDefault();
				if (!canCreate) return;
				createFlow.mutate({
					projectId,
					name: trimmed,
					flow: newFlow(settings.data?.values),
				});
			}}
		>
			<DialogHeader>
				<DialogTitle>New flow</DialogTitle>
				<DialogDescription>
					The flow starts with one Agent node. The editor opens next.
				</DialogDescription>
			</DialogHeader>
			<Field data-invalid={error !== null || undefined}>
				<FieldLabel htmlFor={`${id}-name`}>Flow name</FieldLabel>
				<Input
					id={`${id}-name`}
					value={name}
					onChange={(event) => setName(event.target.value)}
					placeholder="worker-check"
					className="font-mono"
					autoComplete="off"
					spellCheck={false}
					aria-invalid={error !== null}
					aria-describedby={`${id}-hint`}
					autoFocus
				/>
				{problem ? (
					<FieldError id={`${id}-hint`}>{problem}</FieldError>
				) : (
					<FieldDescription id={`${id}-hint`}>
						Use lowercase letters, digits and dashes.
					</FieldDescription>
				)}
			</Field>
			<DialogFooter>
				<DialogClose render={<Button variant="outline" type="button" />}>
					Cancel
				</DialogClose>
				<Button type="submit" disabled={!canCreate}>
					{createFlow.isPending ? (
						<Spinner data-icon="inline-start" />
					) : (
						<PlusIcon data-icon="inline-start" />
					)}
					{createFlow.isPending ? "Creating…" : "Create"}
				</Button>
			</DialogFooter>
		</form>
	);
}
