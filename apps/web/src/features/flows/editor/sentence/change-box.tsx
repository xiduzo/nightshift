import type { Flow, FlowNode } from "@nightshift/flows";
import { Alert, AlertDescription } from "@nightshift/ui/components/alert";
import { Button } from "@nightshift/ui/components/button";
import { TraceLine, TraceTitle } from "@nightshift/ui/components/trace";
import { CircleAlertIcon, SparklesIcon } from "lucide-react";
import { useState } from "react";
import { Markdown } from "@/shared/markdown";
import {
	PromptInput,
	replaceDraft,
	Suggestions,
	useBuiltinPick,
	useFlowAssistant,
} from "../../assistant";
import type { StepChange } from "../../chat";

export function otherSteps(base: Flow, after: Flow, nodeId: string): number {
	const before = new Map(
		base.nodes.map((node) => [node.id, JSON.stringify(node)]),
	);
	return after.nodes.filter(
		(node) =>
			node.id !== nodeId && before.get(node.id) !== JSON.stringify(node),
	).length;
}

export function ChangeBox({
	node,
	picks,
	runs,
	change,
	onAsk,
	onDone,
}: {
	node: FlowNode;
	picks: readonly string[];
	runs: number;
	change: StepChange;
	onAsk: (
		text: string,
		agent: ReturnType<typeof useBuiltinPick>["request"],
	) => void;
	onDone: () => void;
}) {
	const assistant = useFlowAssistant();
	const pick = useBuiltinPick("improver");
	const [text, setText] = useState("");
	if (!assistant) return null;
	const { modelAnswer: _, ...agent } = pick.request;
	const send = (value: string) => onAsk(value, agent);

	if (change.status === "ready") {
		const stale =
			JSON.stringify(assistant.flow) !== JSON.stringify(change.base);
		const others = otherSteps(change.base, change.proposal.flow, node.id);
		return (
			<div className="flex flex-col gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3">
				<span className="flex items-center gap-1.5 text-xs font-medium">
					<SparklesIcon className="size-3.5" aria-hidden="true" />
					The lit parts change when you apply
				</span>
				<Markdown
					text={change.proposal.summary || change.note}
					className="text-sm text-muted-foreground"
				/>
				{others > 0 ? (
					<p className="text-xs text-muted-foreground">
						It also changes {others} other {others === 1 ? "step" : "steps"}.
					</p>
				) : null}
				{stale ? (
					<Alert>
						<CircleAlertIcon />
						<AlertDescription>
							The flow changed after you asked. Ask again to use the new flow.
						</AlertDescription>
					</Alert>
				) : null}
				<div className="flex gap-2">
					<Button
						size="sm"
						disabled={stale}
						onClick={() => {
							replaceDraft(
								assistant,
								change.proposal.flow,
								"Change applied. Save the flow to keep it.",
							);
							onDone();
						}}
					>
						Apply
					</Button>
					<Button variant="ghost" size="sm" onClick={onDone}>
						Discard
					</Button>
				</div>
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-3">
			{change.status === "running" ? (
				<TraceLine status="running" aria-live="polite" className="text-xs">
					<TraceTitle>
						{change.activity ?? "The agent reads the flow"}
					</TraceTitle>
				</TraceLine>
			) : null}
			{change.status === "failed" ? (
				<Alert>
					<CircleAlertIcon />
					<AlertDescription>{change.message}</AlertDescription>
				</Alert>
			) : null}
			{change.status !== "running" && picks.length > 0 ? (
				<div className="flex flex-col gap-1.5">
					{runs > 0 ? (
						<span className="text-xs text-muted-foreground">
							From the last {runs} runs
						</span>
					) : null}
					<Suggestions
						items={picks}
						wrap
						onPick={(value) => {
							setText(value);
							send(value);
						}}
					/>
				</div>
			) : null}
			<PromptInput
				label="Or say what to change"
				value={text}
				onValueChange={setText}
				onSubmit={send}
				placeholder="For example: answer in Dutch, or stop after 10 minutes."
				submitLabel="Ask"
				answering={change.status === "running"}
				onStop={onDone}
				agent={pick.menus}
			/>
		</div>
	);
}
