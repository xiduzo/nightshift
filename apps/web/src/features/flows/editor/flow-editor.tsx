import type { Flow, FlowIssue } from "@nightshift/flows";
import { callersOf } from "@nightshift/flows";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker, useNavigate } from "@tanstack/react-router";
import { ReactFlowProvider, useReactFlow } from "@xyflow/react";
import {
	type ComponentProps,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import { projectQueries } from "@/features/projects";
import { FlowAssistantContext } from "../assistant";
import {
	DeviceNamesContext,
	EnterSubflowContext,
	OpenFlowContext,
	useFlowShape,
	useSubflowStack,
} from "../canvas";
import type { ChatLink } from "../chat";
import { proposalCanvas, useChatPanel } from "../chat";
import type { WorthALook } from "../routes";
import { useTestMarks } from "../test-run";
import type { CatalogEntry } from "./add-node";
import { useNodeAdder } from "./add-node";
import { useFlowClipboard } from "./clipboard";
import { checkFlow } from "./draft";
import { EditorCanvas } from "./editing-canvas";
import { EditorDialogs } from "./editor-dialogs";
import { EditorHeader, type EditorView } from "./editor-header";
import { EditorPanels, InspectorScope, selectionKey } from "./editor-panels";
import { MapView } from "./map-view";
import { ProjectFlowsContext, ProjectFolderContext } from "./project";
import { useRevisionView } from "./revisions";
import { useFlowSave } from "./saving";
import { sectionEdits } from "./sections";
import { selectedInspector } from "./selected-inspector";
import type { PartEdit } from "./sentence";
import {
	createEditingSession,
	type EditingSession,
	useEditingSession,
	useSettledSession,
} from "./session";
import { SubflowView } from "./subflow-view";
import { useCalledFlows } from "./use-called-flows";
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

const CHAT_PANEL_COVERS_PX = 380 + 12;

export function FlowEditor(props: Props) {
	return (
		<ReactFlowProvider>
			<Editor {...props} />
		</ReactFlowProvider>
	);
}

function Editor({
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
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const { fitView } = useReactFlow();

	const [session] = useState(() =>
		createEditingSession(initialFlow, { saved: initiallySaved }),
	);
	const {
		draft,
		canUndo,
		canRedo,
		revision,
		dirty,
		everSaved,
		selection,
		openSection,
		madeSection,
	} = useSettledSession(session);
	const {
		revisionsOpen,
		setRevisionsOpen,
		openRevision,
		setOpenRevision,
		shownRevision,
		setShownRevision,
	} = useRevisionView({ revisionLink, onRevisionLinkUsed });
	const [copying, setCopying] = useState(false);
	const [subflowOf, setSubflowOf] = useState<string | null>(null);

	const {
		projectFlows,
		nodeDefaults,
		policyDefaults,
		connections,
		place,
		deviceNames,
		folder,
	} = useEditorData(projectId, name);
	const testMarks = useTestMarks({ projectId, flowName: name, flow: draft });
	const [testRunId, setTestRunId] = useState<string | null>(null);
	const samples = useNodeSamples({
		projectId,
		flowName: name,
		flow: draft,
		runId: testRunId ?? undefined,
	});
	const shape = useFlowShape(draft);
	const check = useMemo(() => checkFlow(shape, place), [shape, place]);
	const [starting, setStarting] = useState(false);
	const [view, setView] = useState<EditorView>("canvas");
	const { savable } = check;
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [dragging, setDragging] = useState<CatalogEntry | null>(null);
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

	const { openFlow, flowsSupport } = useCalledFlows({
		navigate,
		projectId,
		name,
		draft,
		place,
		nodeDefaults,
		session,
		saveFlow,
		onSaved,
		projectFlows,
	});

	const sections = useMemo(() => sectionEdits(session), [session]);
	const subflowSection = draft.sections?.find(
		(section) => section.id === subflowOf,
	);
	const clipboard = useFlowClipboard(session);
	const { editKeysRef } = useEditorKeys({ save, session, sections });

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
	const callers = projectFlows.flows ? callersOf(name, projectFlows.flows) : [];

	const selectNode = (nodeId: string) => {
		if (session.selectNode(nodeId))
			void fitView({ nodes: [{ id: nodeId }], duration: 300, maxZoom: 1 });
	};

	const selectIssue = (issue: FlowIssue) => {
		if (issue.nodeId && draft.nodes.some((node) => node.id === issue.nodeId)) {
			selectNode(issue.nodeId);
			return;
		}
		const issueSection = draft.sections?.find(
			(section) => section.id === issue.sectionId,
		);
		if (issueSection) {
			session.select({ kind: "section", id: issueSection.id });
			void fitView({
				nodes: [{ id: `section:${issueSection.id}` }],
				duration: 300,
				maxZoom: 1,
			});
			return;
		}
		const edge = draft.edges.find((candidate) => candidate.id === issue.edgeId);
		if (edge) {
			session.select({ kind: "edge", id: edge.id });
			void fitView({
				nodes: [{ id: edge.from }, { id: edge.to }],
				duration: 300,
				maxZoom: 1,
			});
		}
	};

	const selectedNode =
		selection?.kind === "node"
			? draft.nodes.find((node) => node.id === selection.id)
			: undefined;
	const selectedEdge =
		selection?.kind === "edge"
			? draft.edges.find((edge) => edge.id === selection.id)
			: undefined;
	const selectedSection =
		selection?.kind === "section"
			? draft.sections?.find((section) => section.id === selection.id)
			: undefined;

	const subflows = useSubflowStack({
		flow: draft,
		selectedNodeId: selectedNode?.id ?? null,
		beforeEnter: () => {
			session.select(null);
			setSettingsOpen(false);
		},
	});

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
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs after each render that changed the draft, the selection or the open Section.
	useEffect(() => {
		if (!preview) session.settle();
	}, [session, preview, draft, selection, openSection]);
	editKeysRef.current =
		preview || subflows.inside
			? null
			: {
					undo: session.undo,
					redo: session.redo,
					...clipboard,
				};

	const nodeAdder = useNodeAdder({
		session,
		projectId,
		flowName: name,
		flows: projectFlows.flows,
		defaults: nodeDefaults,
		disabled: Boolean(preview) || subflows.inside,
		canCopyKits,
	});

	const previewCheck = useMemo(
		() => preview && checkFlow(preview.proposed, place),
		[preview, place],
	);

	const inspector = selectedInspector({
		selectedNode,
		selectedEdge,
		selectedSection,
		settingsOpen,
		projectId,
		name,
		draft,
		session,
		flowsSupport,
		connections,
		policyDefaults,
		check,
		madeSection,
		sections,
		selectNode,
		setSubflowOf,
	});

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

	const takeLook = (look: WorthALook) => {
		if (look.kind === "no-limit" && mayChange)
			session.edit((flow) => ({
				...flow,
				nodes: flow.nodes.map((node) =>
					node.id === look.nodeId
						? { ...node, timeoutMinutes: look.minutes }
						: node,
				),
			}));
		session.select({ kind: "node", id: look.nodeId });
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
				view={view}
				setView={setView}
			/>

			<DeviceNamesContext.Provider value={deviceNames}>
				<ProjectFlowsContext.Provider value={projectFlows.flows}>
					<ProjectFolderContext.Provider value={folder}>
						<div className="relative h-[calc(100svh-3.5rem)] min-h-0">
							<div className="absolute inset-0" inert={subflows.inside}>
								{view === "map" ? (
									<FlowAssistantContext.Provider value={assistant}>
										<MapView
											projectId={projectId}
											name={name}
											flow={preview?.flow ?? draft}
											selected={preview ? null : (selectedNode ?? null)}
											onSelect={(id) => session.select({ kind: "node", id })}
											builder={
												preview || subflows.inside || !mayChange
													? undefined
													: nodeAdder.builder
											}
											settings={
												selectedNode && !preview ? (
													<InspectorScope
														key={`${selectionKey(selection)}#${revision}`}
														assistant={assistant}
														samples={samples}
														testMarks={testMarks}
													>
														{inspector}
													</InspectorScope>
												) : null
											}
											edit={partEdit}
											onLook={(look) => takeLook(look)}
										/>
									</FlowAssistantContext.Provider>
								) : (
									<OpenFlowContext.Provider value={openFlow}>
										<EnterSubflowContext.Provider value={subflows.enter}>
											<DraftCanvas
												key={
													revisionPreview
														? `revision:${shownRevision?.revisionId}`
														: preview
															? "proposal"
															: "draft"
												}
												session={session}
												shown={preview?.flow}
												routesKey={`${projectId}/${name}${revisionPreview ? `#revision:${shownRevision?.revisionId}` : preview ? "#proposal" : ""}`}
												check={previewCheck ?? check}
												onFlowChange={preview ? ignoreChange : session.edit}
												onMoving={session.moving}
												preview={preview ?? undefined}
												coveredRight={chat.open ? CHAT_PANEL_COVERS_PX : 0}
												onSelect={session.select}
												onMakeSection={sections.makeSection}
												onDropNode={nodeAdder.drop}
												onNodeDoubleClick={subflows.enterNode}
												onPaneDoubleClick={nodeAdder.show}
												onOpenSection={session.openSection}
												flowLabel={name}
												samples={samples}
												test={testMarks}
											/>
										</EnterSubflowContext.Provider>
									</OpenFlowContext.Provider>
								)}
							</div>

							<EditorPanels
								view={view}
								subflows={subflows}
								projectId={projectId}
								name={name}
								draft={draft}
								callers={callers}
								settingsOpen={settingsOpen}
								selection={selection}
								setSettingsOpen={setSettingsOpen}
								session={session}
								shownRevision={shownRevision}
								setShownRevision={setShownRevision}
								setRevisionsOpen={setRevisionsOpen}
								preview={preview}
								chat={chat}
								testRunId={testRunId}
								setTestRunId={setTestRunId}
								nodeAdder={nodeAdder}
								setDragging={setDragging}
								check={check}
								selectIssue={selectIssue}
								dragging={dragging}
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

							{subflows.inside ? (
								<OpenFlowContext.Provider value={openFlow}>
									<SubflowView
										rootFlow={name}
										stack={subflows.stack}
										flows={projectFlows.flows}
										onEnter={subflows.enter}
										onGoTo={subflows.goTo}
										onEdit={openFlow}
									/>
								</OpenFlowContext.Provider>
							) : null}
						</div>
					</ProjectFolderContext.Provider>
				</ProjectFlowsContext.Provider>
			</DeviceNamesContext.Provider>

			<EditorDialogs
				starting={starting}
				setStarting={setStarting}
				projectId={projectId}
				name={name}
				draft={draft}
				testMarks={testMarks}
				setTestRunId={setTestRunId}
				subflowSection={subflowSection}
				setSubflowOf={setSubflowOf}
				projectFlows={projectFlows}
				sections={sections}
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

function ignoreChange() {}

function DraftCanvas({
	session,
	shown,
	...props
}: Omit<
	ComponentProps<typeof EditorCanvas>,
	"flow" | "selection" | "openSection"
> & { session: EditingSession; shown: Flow | undefined }) {
	const { draft, selection, openSection } = useEditingSession(session);
	return (
		<EditorCanvas
			{...props}
			flow={shown ?? draft}
			selection={shown ? null : selection}
			openSection={shown ? null : openSection}
		/>
	);
}
