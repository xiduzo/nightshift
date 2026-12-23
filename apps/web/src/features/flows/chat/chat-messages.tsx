import { citedStepId, type Flow } from "@nightshift/flows";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@nightshift/ui/components/alert";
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
import { Bubble, BubbleContent } from "@nightshift/ui/components/bubble";
import { Button } from "@nightshift/ui/components/button";
import { Marker, MarkerContent } from "@nightshift/ui/components/marker";
import {
	Message,
	MessageContent,
	MessageFooter,
} from "@nightshift/ui/components/message";
import {
	MessageScroller,
	MessageScrollerButton,
	MessageScrollerContent,
	MessageScrollerItem,
	MessageScrollerProvider,
	MessageScrollerViewport,
} from "@nightshift/ui/components/message-scroller";
import { TraceLine, TraceTitle } from "@nightshift/ui/components/trace";
import { CircleAlertIcon, RotateCcwIcon } from "lucide-react";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import type { RunStatus, StepSummary } from "@/shared/api";
import { formatCost } from "@/shared/format";
import { type LinkView, Markdown } from "@/shared/markdown";
import { UsageContext } from "@/shared/usage";
import {
	type AgentMessage,
	appliedFrom,
	type ChatMessage,
	type ChatProposal,
	type ChatThread,
} from "./chat-thread";
import { proposalCanvas } from "./proposal-canvas";
import { ProposalCard } from "./proposal-card";
import { StepCitation } from "./step-citation";

export type ChatRun = {
	id: string;
	status?: RunStatus;
	title?: string;
	steps?: StepSummary[];
} | null;

type Actions = {
	onToggleShown: (messageId: string) => void;
	onApply: (messageId: string, proposal: ChatProposal) => void;
	onDiscard: (messageId: string) => void;
	onRestore: (messageId: string) => void;
};

type Props = Actions & {
	thread: ChatThread;
	streaming: boolean;
	activity: string | null;
	draft: Flow;
	run: ChatRun;
	shownId: string | null;
};

export function ChatMessages(props: Props) {
	const { thread, streaming, activity, draft, run, shownId } = props;
	const latest = useRef(props);
	latest.current = props;
	const actions = useMemo<Actions>(
		() => ({
			onToggleShown: (id) => latest.current.onToggleShown(id),
			onApply: (id, proposal) => latest.current.onApply(id, proposal),
			onDiscard: (id) => latest.current.onDiscard(id),
			onRestore: (id) => latest.current.onRestore(id),
		}),
		[],
	);
	const applied = useMemo(() => appliedFrom(thread), [thread]);
	const last = thread.messages.at(-1);
	return (
		<MessageScrollerProvider autoScroll defaultScrollPosition="end">
			<MessageScroller className="min-h-0 flex-1">
				<MessageScrollerViewport aria-label="Chat with the agent">
					<MessageScrollerContent className="gap-4 p-3">
						{thread.messages.map((message, index) => {
							const answer = thread.messages[index + 1];
							const answering = streaming && message === last;
							return (
								<MessageRow
									key={message.id}
									message={message}
									answerId={answer?.id}
									appliedFromAnswer={answer && applied.get(answer.id)}
									answering={answering}
									activity={answering ? activity : null}
									draft={draft}
									run={run}
									shown={shownId === message.id}
									actions={actions}
								/>
							);
						})}
					</MessageScrollerContent>
				</MessageScrollerViewport>
				<MessageScrollerButton />
			</MessageScroller>
		</MessageScrollerProvider>
	);
}

const MessageRow = memo(function MessageRow({
	message,
	answerId,
	appliedFromAnswer,
	answering,
	activity,
	draft,
	run,
	shown,
	actions,
}: {
	message: ChatMessage;
	answerId: string | undefined;
	appliedFromAnswer: number | undefined;
	answering: boolean;
	activity: string | null;
	draft: Flow;
	run: ChatRun;
	shown: boolean;
	actions: Actions;
}) {
	return (
		<MessageScrollerItem messageId={message.id} className="flex flex-col gap-4">
			{message.role === "person" ? (
				<>
					{answerId !== undefined && appliedFromAnswer !== undefined ? (
						<RestoreCheckpoint
							answerId={answerId}
							later={appliedFromAnswer - 1}
							onRestore={actions.onRestore}
						/>
					) : null}
					<Message align="end">
						<MessageContent>
							<Bubble variant="muted" align="end" className="max-w-[92%]">
								<BubbleContent>
									<p className="break-words whitespace-pre-wrap">
										{message.text}
									</p>
								</BubbleContent>
							</Bubble>
						</MessageContent>
					</Message>
				</>
			) : (
				<AgentAnswer
					message={message}
					answering={answering}
					activity={activity}
					draft={draft}
					run={run}
					shown={shown}
					actions={actions}
				/>
			)}
		</MessageScrollerItem>
	);
});

function RestoreCheckpoint({
	answerId,
	later,
	onRestore,
}: {
	answerId: string;
	later: number;
	onRestore: (messageId: string) => void;
}) {
	const [confirming, setConfirming] = useState(false);
	return (
		<>
			<Marker variant="separator">
				<MarkerContent className="inline-flex items-center gap-2">
					<Button
						variant="outline"
						size="xs"
						title="Put the flow back as it was when you sent this message"
						onClick={() =>
							later > 0 ? setConfirming(true) : onRestore(answerId)
						}
					>
						<RotateCcwIcon data-icon="inline-start" />
						Restore the flow to here
					</Button>
				</MarkerContent>
			</Marker>
			<AlertDialog open={confirming} onOpenChange={setConfirming}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Restore the flow to here?</AlertDialogTitle>
						<AlertDialogDescription>
							{later === 1
								? "This also removes the 1 change you applied after this point."
								: `This also removes the ${later} changes you applied after this point.`}{" "}
							You can undo the restore.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							onClick={() => {
								setConfirming(false);
								onRestore(answerId);
							}}
						>
							Restore the flow
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

function AgentAnswer({
	message,
	answering,
	activity,
	draft,
	run,
	shown,
	actions,
}: {
	message: AgentMessage;
	answering: boolean;
	activity: string | null;
	draft: Flow;
	run: ChatRun;
	shown: boolean;
	actions: Actions;
}) {
	const usage = message.usage;
	return (
		<Message>
			<MessageContent>
				{message.text ? <AnswerText text={message.text} run={run} /> : null}
				{answering ? (
					<TraceLine status="running" aria-live="polite" className="text-xs">
						<TraceTitle>{activity ?? "The agent is working…"}</TraceTitle>
					</TraceLine>
				) : null}
				{message.proposal ? (
					<ProposalMessage
						proposal={message.proposal}
						draft={draft}
						shown={shown}
						onToggleShown={() => actions.onToggleShown(message.id)}
						onApply={() =>
							message.proposal && actions.onApply(message.id, message.proposal)
						}
						onDiscard={() => actions.onDiscard(message.id)}
					/>
				) : null}
				{message.error ? (
					<Alert variant="destructive">
						<CircleAlertIcon aria-hidden="true" />
						<AlertTitle>The agent could not answer</AlertTitle>
						<AlertDescription>{message.error}</AlertDescription>
					</Alert>
				) : null}
				{message.stopped ? (
					<p className="text-xs text-muted-foreground">
						You stopped the answer.
					</p>
				) : null}
				{usage && !answering ? <AnswerUsage usage={usage} /> : null}
			</MessageContent>
		</Message>
	);
}

const AnswerText = memo(function AnswerText({
	text,
	run,
}: {
	text: string;
	run: ChatRun;
}) {
	const link = useCallback<LinkView>(
		({ href, children }) => {
			const stepId = citedStepId(href);
			if (stepId === undefined) return undefined;
			if (!run) return children;
			return (
				<StepCitation
					runId={run.id}
					runStatus={run.status}
					step={run.steps?.find((step) => step.id === stepId)}
				>
					{children}
				</StepCitation>
			);
		},
		[run],
	);
	return <Markdown text={text} link={link} />;
});

function AnswerUsage({ usage }: { usage: NonNullable<AgentMessage["usage"]> }) {
	const cost =
		usage.costUsd !== undefined ? formatCost(usage.costUsd) : undefined;
	const tokens = usage.inputTokens + usage.outputTokens > 0;
	if (!tokens && cost === undefined) return null;
	return (
		<MessageFooter className="items-center gap-2 px-0 font-normal">
			{tokens ? (
				<UsageContext size="xs" usage={usage} cost={cost} />
			) : (
				<span title="What this answer cost">{cost}</span>
			)}
		</MessageFooter>
	);
}

function ProposalMessage({
	proposal,
	draft,
	shown,
	onToggleShown,
	onApply,
	onDiscard,
}: {
	proposal: ChatProposal;
	draft: Flow;
	shown: boolean;
	onToggleShown: () => void;
	onApply: () => void;
	onDiscard: () => void;
}) {
	const canvas = useMemo(
		() => proposalCanvas(draft, proposal.proposal.flow),
		[draft, proposal.proposal.flow],
	);
	const draftJson = useMemo(() => JSON.stringify(draft), [draft]);
	return (
		<ProposalCard
			proposal={proposal}
			canvas={canvas}
			shown={shown}
			stale={draftJson !== proposal.baseJson}
			onToggleShown={onToggleShown}
			onApply={onApply}
			onDiscard={onDiscard}
		/>
	);
}
