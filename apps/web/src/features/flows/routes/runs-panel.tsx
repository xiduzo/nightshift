import { formatDay } from "@nightshift/client";
import type { Flow } from "@nightshift/flows";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import { useMayChange } from "@/features/projects";
import { costAnswer, workAnswer, youAnswer } from "./answers";
import type { HandleContext } from "./handle-list";
import { LastChange } from "./last-change";
import {
	CostEvidence,
	Question,
	WorkEvidence,
	YouEvidence,
} from "./run-questions";
import type { useFlowRoutes } from "./use-flow-routes";

export function RunsPanel({
	projectId,
	flowName,
	flow,
	insights,
	onLimit,
	onSelect,
}: {
	projectId: string;
	flowName: string;
	flow: Flow;
	insights: ReturnType<typeof useFlowRoutes>;
	onLimit: (nodeId: string, minutes: number) => void;
	onSelect: (nodeId: string) => void;
}) {
	const mayChange = useMayChange();
	const { routes, changes, handles, loading, cleaner } = insights;
	const context: HandleContext = {
		projectId,
		flowName,
		mayChange,
		busy: cleaner?.busy ?? false,
		onHandle: (handle) => {
			if (handle.kind === "no-limit") onLimit(handle.nodeId, handle.minutes);
			if (handle.kind === "cleaner-wait") cleaner?.apply();
		},
	};
	if (loading) return <PanelSkeleton />;
	if (!routes || routes.runs === 0)
		return (
			<Empty>
				<EmptyHeader>
					<EmptyTitle>No runs yet</EmptyTitle>
					<EmptyDescription>
						Run the flow. Its numbers show here and on the map.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	const last = changes?.lastChange;
	const worse =
		last?.verdict === "worse"
			? {
					at: last.change.at,
					runs: last.after.runs,
					finished: last.after.finished,
				}
			: null;
	return (
		<div className="flex flex-col gap-8 p-6">
			{routes.from !== null ? (
				<p className="text-xs text-muted-foreground">
					{routes.runs === 1 ? "1 run" : `${routes.runs} runs`} since{" "}
					{formatDay(routes.from)}
				</p>
			) : null}
			{changes ? <LastChange changes={changes} /> : null}
			<Question
				title="Does it work?"
				answer={workAnswer(flow, routes, worse, formatDay)}
				handles={handles.work}
				context={context}
			>
				<WorkEvidence flow={flow} routes={routes} onSelect={onSelect} />
			</Question>
			<Question
				title="What does it cost?"
				answer={costAnswer(routes)}
				handles={handles.cost}
				context={context}
			>
				<CostEvidence flow={flow} routes={routes} onSelect={onSelect} />
			</Question>
			<Question
				title="When does it need you?"
				answer={youAnswer(flow, routes)}
				handles={handles.you}
				context={context}
			>
				<YouEvidence
					flow={flow}
					routes={routes}
					changes={changes}
					onSelect={onSelect}
				/>
			</Question>
		</div>
	);
}

function PanelSkeleton() {
	return (
		<div className="flex flex-col gap-4 p-6">
			<Skeleton className="h-5 w-32" />
			<Skeleton className="h-12 w-full" />
			<Skeleton className="h-3 w-full" />
			<Skeleton className="h-20 w-full" />
		</div>
	);
}
