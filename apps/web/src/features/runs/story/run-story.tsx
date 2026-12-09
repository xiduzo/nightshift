import type { FirstPart } from "@nightshift/client";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import { Marker, MarkerContent } from "@nightshift/ui/components/marker";
import {
	MessageScroller,
	MessageScrollerButton,
	MessageScrollerContent,
	MessageScrollerItem,
	MessageScrollerViewport,
	useMessageScroller,
} from "@nightshift/ui/components/message-scroller";
import { ListTodoIcon } from "lucide-react";
import { Fragment, type ReactNode, useEffect } from "react";
import type { Artifact, RunDetail, RunStatus, StepSummary } from "@/shared/api";
import { formatTime } from "@/shared/format";
import type { ItemScope } from "../steps";
import { emptyTranscript, type TranscriptState } from "../transcript";
import { FirstPartItem } from "./first-part";
import { StepChapter } from "./step-chapter";

export type StepPick = { stepId: string; seq: number };

export function RunStory({
	run,
	steps,
	story,
	status,
	transcripts,
	artifacts,
	connecting,
	seen,
	pick,
	warnedStepIds,
	focus,
	onSelectItem,
	onShowStep,
	stepAction,
	stepContext,
	ending,
	firstPart,
}: {
	run: RunDetail;
	steps: StepSummary[];
	story: StepSummary[];
	status: RunStatus;
	transcripts: ReadonlyMap<string, TranscriptState>;
	artifacts: Artifact[];
	connecting: boolean;
	seen: number | null;
	pick: StepPick | null;
	warnedStepIds: ReadonlySet<string>;
	focus: ItemScope;
	onSelectItem: (scope: ItemScope) => void;
	onShowStep: (stepId: string) => void;
	stepAction?: (step: StepSummary) => ReactNode;
	stepContext?: (step: StepSummary) => ReactNode;
	ending: ReactNode;
	firstPart: FirstPart | null;
}) {
	const { scrollToMessage } = useMessageScroller();

	useEffect(() => {
		if (!pick) return;
		const id = pick.stepId;
		const frame = requestAnimationFrame(() =>
			scrollToMessage(id, { align: "start", behavior: "smooth" }),
		);
		return () => cancelAnimationFrame(frame);
	}, [pick, scrollToMessage]);

	if (story.length === 0 && firstPart !== null && !focus) {
		return (
			<MessageScroller>
				<MessageScrollerViewport aria-label="The run, step by step">
					<MessageScrollerContent className="mx-auto w-full max-w-3xl gap-6 px-4 py-6 md:px-8">
						<FirstPartItem
							part={firstPart}
							runFolder={run.runFolder === true}
						/>
						<div className="flex flex-col gap-3 empty:hidden">{ending}</div>
					</MessageScrollerContent>
				</MessageScrollerViewport>
			</MessageScroller>
		);
	}

	if (story.length === 0) {
		return (
			<Empty>
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<ListTodoIcon aria-hidden="true" />
					</EmptyMedia>
					<EmptyTitle>No steps yet</EmptyTitle>
					<EmptyDescription>
						{focus
							? "The steps of this call show here once they start."
							: "The first one starts in a moment."}
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	const firstNew =
		seen === null ? undefined : story.find((step) => step.startedAt > seen);
	const answerPending = run.commands.some((c) => c.kind === "gate.resolve");

	return (
		<MessageScroller>
			<MessageScrollerViewport aria-label="The run, step by step">
				<MessageScrollerContent className="mx-auto w-full max-w-3xl gap-6 px-4 py-6 md:px-8">
					{story.map((step, index) => {
						return (
							<Fragment key={step.id}>
								{step === firstNew && index > 0 && seen !== null ? (
									<Marker
										variant="separator"
										className="text-xs font-medium text-destructive before:bg-destructive/40 after:bg-destructive/40"
									>
										<MarkerContent>
											New since you looked · {formatTime(seen)}
										</MarkerContent>
									</Marker>
								) : null}
								<MessageScrollerItem messageId={step.id}>
									<StepChapter
										run={run}
										steps={steps}
										step={step}
										runStatus={status}
										transcript={transcripts.get(step.id) ?? emptyTranscript}
										artifacts={artifacts}
										connecting={connecting}
										answerPending={answerPending}
										warned={warnedStepIds.has(step.id)}
										focus={focus}
										onSelectItem={onSelectItem}
										onShowStep={onShowStep}
										stepContext={stepContext}
										stepAction={stepAction}
									/>
								</MessageScrollerItem>
							</Fragment>
						);
					})}
					<div className="flex flex-col gap-3 empty:hidden">{ending}</div>
				</MessageScrollerContent>
			</MessageScrollerViewport>
			<MessageScrollerButton />
		</MessageScroller>
	);
}
