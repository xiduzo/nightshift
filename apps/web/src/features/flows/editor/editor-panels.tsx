import type { callersOf, Flow, FlowIssue } from "@nightshift/flows";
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
import { NodeSamplesContext, type useSubflowStack } from "../canvas";
import {
	type ChatLink,
	FlowChat,
	ProposalBar,
	type useChatPanel,
} from "../chat";
import type { TestMarksApi } from "../test-run";
import { FollowingBar, TestMarksContext } from "../test-run";
import type { CatalogEntry } from "./add-node";
import { NodeDock, type useNodeAdder } from "./add-node";
import type { checkFlow } from "./draft";
import type { EditorView } from "./editor-header";
import { FlowTitleCard } from "./flow-title-card";
import { FloatingInspector } from "./inspector";
import { IssuesPopover } from "./issues-popover";
import type { useRevisionView } from "./revisions";
import type { selectedInspector } from "./selected-inspector";
import type { EditingSession, Selection } from "./session";
import type { useNodeSamples } from "./use-node-samples";

export function EditorPanels({
	view,
	subflows,
	projectId,
	name,
	draft,
	callers,
	settingsOpen,
	selection,
	setSettingsOpen,
	session,
	shownRevision,
	setShownRevision,
	setRevisionsOpen,
	preview,
	chat,
	testRunId,
	setTestRunId,
	nodeAdder,
	setDragging,
	check,
	selectIssue,
	dragging,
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
	view: EditorView;
	subflows: ReturnType<typeof useSubflowStack>;
	projectId: string;
	name: string;
	draft: Flow;
	callers: ReturnType<typeof callersOf>;
	settingsOpen: boolean;
	selection: Selection;
	setSettingsOpen: Dispatch<SetStateAction<boolean>>;
	session: EditingSession;
	shownRevision: ReturnType<typeof useRevisionView>["shownRevision"];
	setShownRevision: ReturnType<typeof useRevisionView>["setShownRevision"];
	setRevisionsOpen: Dispatch<SetStateAction<boolean>>;
	preview: ReturnType<typeof useChatPanel>["preview"];
	chat: ReturnType<typeof useChatPanel>;
	testRunId: string | null;
	setTestRunId: Dispatch<SetStateAction<string | null>>;
	nodeAdder: ReturnType<typeof useNodeAdder>;
	setDragging: Dispatch<SetStateAction<CatalogEntry | null>>;
	check: ReturnType<typeof checkFlow>;
	selectIssue: (issue: FlowIssue) => void;
	dragging: CatalogEntry | null;
	project: ComponentProps<typeof CopyProjectHere>["project"] | undefined;
	inspector: ReturnType<typeof selectedInspector>;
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
		<div
			className="pointer-events-none absolute inset-0"
			hidden={subflows.inside}
		>
			{view === "map" ? null : (
				<FlowTitleCard
					projectId={projectId}
					name={name}
					flow={draft}
					callers={callers}
					settingsOpen={settingsOpen && selection === null}
					onToggleSettings={() => {
						setSettingsOpen((open) => selection !== null || !open);
						session.select(null);
					}}
					className="pointer-events-auto absolute top-3 left-3 w-[min(24rem,calc(100%-1.5rem))]"
				/>
			)}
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
					{view === "map" ? null : (
						<NodeDock
							adder={nodeAdder}
							onDragChange={setDragging}
							className="pointer-events-auto absolute top-1/2 left-3 -translate-y-1/2"
						/>
					)}
					<IssuesPopover
						check={check}
						onSelect={selectIssue}
						className="pointer-events-auto absolute right-3 bottom-3 lg:top-3 lg:right-auto lg:bottom-auto lg:left-1/2 lg:-translate-x-1/2"
					/>
				</>
			)}
			{dragging ? (
				<div className="absolute inset-3 flex items-end justify-center rounded-xl border-2 border-dashed border-primary/40 pb-20">
					<span className="rounded-full bg-background px-3 py-1 text-xs text-muted-foreground shadow-sm">
						{dragging.add.kind === "node"
							? `Drop to add the ${dragging.label} node here`
							: `Drop to add ${dragging.label} here`}
					</span>
				</div>
			) : null}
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
			{inspector &&
			!preview &&
			(view !== "map" || selection?.kind !== "node") ? (
				<FloatingInspector
					label={selection ? "Selected" : "Flow settings"}
					onClose={closeInspector}
					className={cn(
						"absolute top-3 right-3 bottom-3 w-[min(400px,calc(100%-1.5rem))]",
						chat.open && "lg:right-[calc(380px+1.5rem)]",
					)}
				>
					<InspectorScope
						key={`${selectionKey(selection)}#${revision}`}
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

export function InspectorScope({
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

export function selectionKey(selection: Selection): string {
	if (!selection) return "flow";
	return selection.kind === "nodes"
		? `nodes:${selection.ids.join(",")}:${(selection.sections ?? []).join(",")}`
		: `${selection.kind}:${selection.id}`;
}
