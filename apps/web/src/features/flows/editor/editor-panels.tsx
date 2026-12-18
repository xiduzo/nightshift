import type { FlowIssue } from "@nightshift/flows";
import { Button } from "@nightshift/ui/components/button";
import { cn } from "@nightshift/ui/lib/utils";
import { HistoryIcon } from "lucide-react";
import type {
	ComponentProps,
	Dispatch,
	ReactNode,
	SetStateAction,
} from "react";
import { CopyProjectHere, notHere } from "@/features/projects";
import { hoverTime } from "@/shared/format";
import type { FlowAssistant } from "../assistant";
import { FlowAssistantContext } from "../assistant";
import {
	type ChatLink,
	FlowChat,
	ProposalBar,
	type useChatPanel,
} from "../chat";
import { NodeSamplesContext } from "../samples";
import type { TestMarksApi } from "../test-run";
import { FollowingBar, TestMarksContext } from "../test-run";
import type { checkFlow } from "./draft";
import { FloatingInspector } from "./inspector";
import { IssuesPopover } from "./issues-popover";
import type { useRevisionView } from "./revisions";
import type { useNodeSamples } from "./use-node-samples";

export function EditorPanels({
	shownRevision,
	setShownRevision,
	setRevisionsOpen,
	preview,
	chat,
	testRunId,
	setTestRunId,
	check,
	selectIssue,
	project,
	inspector,
	closeInspector,
	assistant,
	savable,
	chatLink,
	onChatLinkUsed,
	revision,
	samples,
	testMarks,
}: {
	shownRevision: ReturnType<typeof useRevisionView>["shownRevision"];
	setShownRevision: ReturnType<typeof useRevisionView>["setShownRevision"];
	setRevisionsOpen: Dispatch<SetStateAction<boolean>>;
	preview: ReturnType<typeof useChatPanel>["preview"];
	chat: ReturnType<typeof useChatPanel>;
	testRunId: string | null;
	setTestRunId: Dispatch<SetStateAction<string | null>>;
	check: ReturnType<typeof checkFlow>;
	selectIssue: (issue: FlowIssue) => void;
	project: ComponentProps<typeof CopyProjectHere>["project"] | undefined;
	inspector: ReactNode;
	closeInspector: () => void;
	assistant: FlowAssistant;
	savable: boolean;
	chatLink: ChatLink | undefined;
	onChatLinkUsed: (() => void) | undefined;
	revision: number;
	samples: ReturnType<typeof useNodeSamples>;
	testMarks: TestMarksApi;
}) {
	return (
		<div className="pointer-events-none absolute inset-0">
			{shownRevision ? (
				<ProposalBar
					title={`What the revision of ${hoverTime(shownRevision.at)} changed`}
					onHide={() => setShownRevision(null)}
					className="pointer-events-auto absolute bottom-3 left-1/2 w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2"
				>
					<Button
						variant="outline"
						size="sm"
						onClick={() => {
							setShownRevision(null);
							setRevisionsOpen(true);
						}}
					>
						<HistoryIcon data-icon="inline-start" />
						Back to revisions
					</Button>
				</ProposalBar>
			) : preview ? (
				<ProposalBar
					onHide={chat.hidePreview}
					className="pointer-events-auto absolute bottom-3 left-1/2 w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2"
				/>
			) : (
				<>
					{testRunId ? (
						<FollowingBar
							runId={testRunId}
							onShowNewest={() => setTestRunId(null)}
							className="pointer-events-auto absolute bottom-3 left-1/2 w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2"
						/>
					) : null}
					<IssuesPopover
						check={check}
						onSelect={selectIssue}
						className="pointer-events-auto absolute right-3 bottom-3 lg:top-3 lg:right-auto lg:bottom-auto lg:left-1/2 lg:-translate-x-1/2"
					/>
				</>
			)}
			<FlowChat
				assistant={assistant}
				savable={savable}
				link={chatLink}
				onLinkUsed={onChatLinkUsed}
				control={chat.control}
				notice={
					project && notHere(project) ? (
						<CopyProjectHere project={project} />
					) : null
				}
				className="pointer-events-auto absolute top-3 right-3 bottom-3 w-[min(380px,calc(100%-1.5rem))]"
			/>
			{inspector && !preview ? (
				<FloatingInspector
					label="Flow settings"
					onClose={closeInspector}
					className={cn(
						"absolute top-3 right-3 bottom-3 w-[min(400px,calc(100%-1.5rem))]",
						chat.open && "lg:right-[calc(380px+1.5rem)]",
					)}
				>
					<InspectorScope
						key={revision}
						assistant={assistant}
						samples={samples}
						testMarks={testMarks}
					>
						{inspector}
					</InspectorScope>
				</FloatingInspector>
			) : null}
		</div>
	);
}

function InspectorScope({
	assistant,
	samples,
	testMarks,
	children,
}: {
	assistant: FlowAssistant;
	samples: ReturnType<typeof useNodeSamples>;
	testMarks: TestMarksApi;
	children: ReactNode;
}) {
	return (
		<FlowAssistantContext.Provider value={assistant}>
			<NodeSamplesContext.Provider value={samples}>
				<TestMarksContext.Provider value={testMarks}>
					{children}
				</TestMarksContext.Provider>
			</NodeSamplesContext.Provider>
		</FlowAssistantContext.Provider>
	);
}
