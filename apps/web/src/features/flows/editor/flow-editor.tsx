import type { Flow, FlowIssue } from "@nightshift/flows";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { useCallback, useMemo, useState } from "react";
import { projectQueries } from "@/features/projects";
import { FlowAssistantContext } from "../assistant";
import type { ChatLink } from "../chat";
import { proposalCanvas, useChatPanel } from "../chat";
import { useTestMarks } from "../test-run";
import { useNodeAdder } from "./add-node";
import { checkFlow } from "./draft";
import { EditorDialogs } from "./editor-dialogs";
import { EditorHeader } from "./editor-header";
import { EditorPanels } from "./editor-panels";
import { FlowInspector } from "./inspector";
import { FlowIssues } from "./issues-popover";
import { MapView } from "./map-view";
import { ProjectFlowsContext, ProjectFolderContext } from "./project";
import { useRevisionView } from "./revisions";
import { useFlowSave } from "./saving";
import type { PartEdit } from "./sentence";
import { createEditingSession, useEditingSession } from "./session";
import { useEditorData } from "./use-editor-data";
import { useEditorKeys, useEscapeCloses } from "./use-editor-keys";
import { useNodeSamples } from "./use-node-samples";

type Props = {
	projectId: string;
	projectName: string | undefined;
	name: string;
	initialFlow: Flow;
	initiallySaved: boolean;
	chatLink?: ChatLink;
	onChatLinkUsed?: () => void;
	revisionLink?: string;
	onRevisionLinkUsed?: () => void;
	canCopyKits?: boolean;
};

export function FlowEditor({
	projectId,
	projectName,
	name,
	initialFlow,
	initiallySaved,
	chatLink,
	onChatLinkUsed,
	revisionLink,
	onRevisionLinkUsed,
	canCopyKits = true,
}: Props) {
	const queryClient = useQueryClient();

	const [session] = useState(() =>
		createEditingSession(initialFlow, { saved: initiallySaved }),
	);
	const { draft, canUndo, canRedo, revision, dirty, everSaved, selected } =
		useEditingSession(session);
	const {
		revisionsOpen,
		setRevisionsOpen,
		openRevision,
		setOpenRevision,
		shownRevision,
		setShownRevision,
	} = useRevisionView({ revisionLink, onRevisionLinkUsed });
	const [copying, setCopying] = useState(false);

	const { projectFlows, nodeDefaults, policyDefaults, place, folder } =
		useEditorData(projectId, name);
	const testMarks = useTestMarks({ projectId, flowName: name, flow: draft });
	const [testRunId, setTestRunId] = useState<string | null>(null);
	const samples = useNodeSamples({
		projectId,
		flowName: name,
		flow: draft,
		runId: testRunId ?? undefined,
	});
	const check = useMemo(() => checkFlow(draft, place), [draft, place]);
	const [starting, setStarting] = useState(false);
	const { savable } = check;
	const [settingsOpen, setSettingsOpen] = useState(false);
	const errorCount = check.issues.filter(
		(issue) => issue.severity === "error",
	).length;

	const { mayChange, saveFlow, exportFlow, onSaved, save } = useFlowSave({
		session,
		queryClient,
		projectId,
		name,
		dirty,
		savable,
	});

	const { editKeysRef } = useEditorKeys({ save });

	const blocker = useBlocker({
		shouldBlockFn: () => session.get().dirty,
		enableBeforeUnload: () => session.get().dirty,
		withResolver: true,
	});

	const runBlockedBy = dirty
		? "Save the flow first."
		: errorCount > 0
			? "Fix the errors first."
			: null;

	const selectNode = (nodeId: string) => session.select(nodeId);

	const selectIssue = (issue: FlowIssue) => {
		const nodeId =
			issue.nodeId ??
			draft.edges.find((edge) => edge.id === issue.edgeId)?.from ??
			draft.sections?.find((section) => section.id === issue.sectionId)
				?.nodes[0];
		if (nodeId) selectNode(nodeId);
	};

	const selectedNode =
		selected !== null
			? draft.nodes.find((node) => node.id === selected)
			: undefined;
	const assistant = {
		projectId,
		flowName: name,
		flow: draft,
		readFlow: () => session.get().draft,
		changeFlow: session.edit,
	};
	const project = useQuery(projectQueries.list()).data?.find(
		(p) => p.id === projectId,
	);
	const chat = useChatPanel(draft, {
		openAtStart: !initiallySaved,
		link: chatLink,
	});
	const revisionPreview = useMemo(
		() =>
			shownRevision
				? proposalCanvas(shownRevision.before, shownRevision.after)
				: null,
		[shownRevision],
	);
	const preview = revisionPreview ?? chat.preview;
	editKeysRef.current = preview
		? null
		: { undo: session.undo, redo: session.redo };

	const nodeAdder = useNodeAdder({
		session,
		projectId,
		flowName: name,
		flows: projectFlows.flows,
		defaults: nodeDefaults,
		disabled: Boolean(preview),
		canCopyKits,
	});

	const inspector =
		settingsOpen && !selectedNode ? (
			<FlowInspector
				flow={draft}
				name={name}
				projectId={projectId}
				policyDefaults={policyDefaults}
				onChange={(change) => session.edit(change, "settings")}
			/>
		) : null;

	const partEdit =
		mayChange && !preview
			? (nodeId: string): PartEdit => ({
					node: (update) =>
						session.edit(
							(flow) => ({
								...flow,
								nodes: flow.nodes.map((node) =>
									node.id === nodeId ? update(node) : node,
								),
							}),
							`node:${nodeId}`,
						),
					flow: (update) => session.edit(update, `node:${nodeId}`),
				})
			: undefined;

	const setLimit = (nodeId: string, minutes: number) => {
		if (mayChange)
			session.edit((flow) => ({
				...flow,
				nodes: flow.nodes.map((node) =>
					node.id === nodeId ? { ...node, timeoutMinutes: minutes } : node,
				),
			}));
		session.select(nodeId);
	};

	const closeInspector = useCallback(() => {
		session.select(null);
		setSettingsOpen(false);
	}, [session]);
	const inspectorOpen = inspector !== null && !preview;
	useEscapeCloses({ inspectorOpen, starting, closeInspector });

	return (
		<>
			<EditorHeader
				projectName={projectName}
				projectId={projectId}
				name={name}
				mayChange={mayChange}
				saveFlow={saveFlow}
				dirty={dirty}
				savable={savable}
				save={save}
				canUndo={canUndo}
				canRedo={canRedo}
				preview={preview}
				session={session}
				setShownRevision={setShownRevision}
				setRevisionsOpen={setRevisionsOpen}
				everSaved={everSaved}
				exportFlow={exportFlow}
				setCopying={setCopying}
				chat={chat}
				testMarks={testMarks}
				selectNode={selectNode}
				setStarting={setStarting}
				runBlockedBy={runBlockedBy}
				openSettings={() => {
					session.select(null);
					setSettingsOpen(true);
				}}
			/>

			<ProjectFlowsContext.Provider value={projectFlows.flows}>
				<ProjectFolderContext.Provider value={folder}>
					<div className="relative h-[calc(100svh-3.5rem)] min-h-0">
						<div className="absolute inset-0">
							<FlowAssistantContext.Provider value={assistant}>
								<MapView
									projectId={projectId}
									name={name}
									flow={preview?.flow ?? draft}
									selected={preview ? null : (selectedNode ?? null)}
									onSelect={selectNode}
									builder={
										preview || !mayChange ? undefined : nodeAdder.builder
									}
									edit={partEdit}
									onLimit={setLimit}
									onClose={() => session.select(null)}
									issues={
										<FlowIssues
											check={check}
											onSelect={selectIssue}
											className="px-6 pt-6"
										/>
									}
								/>
							</FlowAssistantContext.Provider>
						</div>

						<EditorPanels
							shownRevision={shownRevision}
							setShownRevision={setShownRevision}
							setRevisionsOpen={setRevisionsOpen}
							preview={preview}
							chat={chat}
							testRunId={testRunId}
							setTestRunId={setTestRunId}
							check={check}
							selectIssue={selectIssue}
							project={project}
							inspector={inspector}
							closeInspector={closeInspector}
							assistant={assistant}
							savable={savable}
							chatLink={chatLink}
							onChatLinkUsed={onChatLinkUsed}
							revision={revision}
							samples={samples}
							testMarks={testMarks}
						/>
					</div>
				</ProjectFolderContext.Provider>
			</ProjectFlowsContext.Provider>

			<EditorDialogs
				starting={starting}
				setStarting={setStarting}
				projectId={projectId}
				name={name}
				draft={draft}
				testMarks={testMarks}
				setTestRunId={setTestRunId}
				revisionsOpen={revisionsOpen}
				setRevisionsOpen={setRevisionsOpen}
				openRevision={openRevision}
				setOpenRevision={setOpenRevision}
				dirty={dirty}
				chat={chat}
				session={session}
				setShownRevision={setShownRevision}
				onSaved={onSaved}
				copying={copying}
				setCopying={setCopying}
				blocker={blocker}
			/>
		</>
	);
}
