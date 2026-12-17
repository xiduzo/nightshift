import { Button } from "@nightshift/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuTrigger,
} from "@nightshift/ui/components/dropdown-menu";
import {
	ToggleGroup,
	ToggleGroupItem,
} from "@nightshift/ui/components/toggle-group";
import {
	CopyIcon,
	DownloadIcon,
	HistoryIcon,
	MoreHorizontalIcon,
	PlayIcon,
	Redo2Icon,
	RouteIcon,
	Undo2Icon,
	WorkflowIcon,
} from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { AgentButton } from "@/shared/agent-button";
import { SiteHeader } from "@/shared/page";
import type { useChatPanel } from "../chat";
import type { TestMarksApi } from "../test-run";
import { TestBadge } from "../test-run";
import type { useRevisionView } from "./revisions";
import type { useFlowSave } from "./saving";
import { SaveButton } from "./saving";
import type { EditingSession } from "./session";

export type EditorView = "canvas" | "map";

export function EditorHeader({
	projectName,
	projectId,
	name,
	mayChange,
	saveFlow,
	dirty,
	savable,
	save,
	canUndo,
	canRedo,
	preview,
	session,
	setShownRevision,
	setRevisionsOpen,
	everSaved,
	exportFlow,
	setCopying,
	chat,
	testMarks,
	selectNode,
	setStarting,
	runBlockedBy,
	view,
	setView,
}: {
	projectName: string | undefined;
	projectId: string;
	name: string;
	mayChange: boolean;
	saveFlow: ReturnType<typeof useFlowSave>["saveFlow"];
	dirty: boolean;
	savable: boolean;
	save: () => void;
	canUndo: boolean;
	canRedo: boolean;
	preview: ReturnType<typeof useChatPanel>["preview"];
	session: EditingSession;
	setShownRevision: ReturnType<typeof useRevisionView>["setShownRevision"];
	setRevisionsOpen: Dispatch<SetStateAction<boolean>>;
	everSaved: boolean;
	exportFlow: () => Promise<void>;
	setCopying: Dispatch<SetStateAction<boolean>>;
	chat: ReturnType<typeof useChatPanel>;
	testMarks: TestMarksApi;
	selectNode: (nodeId: string) => void;
	setStarting: Dispatch<SetStateAction<boolean>>;
	runBlockedBy: string | null;
	view: EditorView;
	setView: (view: EditorView) => void;
}) {
	return (
		<SiteHeader
			crumbs={[
				{ label: "Home", link: { to: "/" } },
				{
					label: projectName ?? "Project",
					link: { to: "/projects/$projectId", params: { projectId } },
				},
				{
					label: "Flows",
					link: { to: "/projects/$projectId/flows", params: { projectId } },
				},
				{ label: <span className="font-mono">{name}</span> },
			]}
		>
			<ToggleGroup
				variant="outline"
				size="sm"
				spacing={0}
				aria-label="View"
				value={[view]}
				onValueChange={(value) => {
					const next = value[0] as EditorView | undefined;
					if (next) setView(next);
				}}
			>
				<ToggleGroupItem value="canvas">
					<WorkflowIcon />
					Canvas
				</ToggleGroupItem>
				<ToggleGroupItem value="map">
					<RouteIcon />
					Map
				</ToggleGroupItem>
			</ToggleGroup>
			<SaveButton
				state={
					saveFlow.isPending
						? "saving"
						: !dirty
							? "saved"
							: !savable
								? "blocked"
								: saveFlow.isError
									? "failed"
									: "unsaved"
				}
				mayChange={mayChange}
				onClick={save}
			/>
			<DropdownMenu>
				<DropdownMenuTrigger
					render={
						<Button
							variant="outline"
							size="icon-sm"
							aria-label={`More actions for ${name}`}
						/>
					}
				>
					<MoreHorizontalIcon />
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" className="w-56">
					<DropdownMenuGroup>
						<DropdownMenuItem
							disabled={!canUndo || preview !== null}
							onClick={() => session.undo()}
						>
							<Undo2Icon aria-hidden="true" />
							Undo
							<DropdownMenuShortcut>⌘Z</DropdownMenuShortcut>
						</DropdownMenuItem>
						<DropdownMenuItem
							disabled={!canRedo || preview !== null}
							onClick={() => session.redo()}
						>
							<Redo2Icon aria-hidden="true" />
							Redo
							<DropdownMenuShortcut>⇧⌘Z</DropdownMenuShortcut>
						</DropdownMenuItem>
					</DropdownMenuGroup>
					<DropdownMenuSeparator />
					<DropdownMenuItem
						onClick={() => {
							setShownRevision(null);
							setRevisionsOpen(true);
						}}
					>
						<HistoryIcon aria-hidden="true" />
						Revisions
					</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuItem
						disabled={!everSaved}
						onClick={() => void exportFlow()}
					>
						<DownloadIcon aria-hidden="true" />
						Export as file
					</DropdownMenuItem>
					<DropdownMenuItem
						disabled={!mayChange || !everSaved}
						onClick={() => setCopying(true)}
					>
						<CopyIcon aria-hidden="true" />
						Copy into project…
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			<AgentButton
				entry="flow.build"
				variant={chat.open ? "secondary" : "outline"}
				aria-pressed={chat.open}
				onClick={chat.toggle}
			/>
			<TestBadge test={testMarks} onSelectNode={selectNode} />
			<Button
				size="sm"
				onClick={() => setStarting(true)}
				disabled={runBlockedBy !== null}
				title={runBlockedBy ?? "Run this flow"}
			>
				<PlayIcon data-icon="inline-start" />
				Run
			</Button>
		</SiteHeader>
	);
}
