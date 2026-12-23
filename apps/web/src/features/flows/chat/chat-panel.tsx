import { runStatusLabel } from "@nightshift/client";
import { builtinAgent, type Flow } from "@nightshift/flows";
import { Badge } from "@nightshift/ui/components/badge";
import { Button } from "@nightshift/ui/components/button";
import { Card } from "@nightshift/ui/components/card";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import { cn } from "@nightshift/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { HistoryIcon, SparklesIcon, SquarePenIcon, XIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useBuiltinAgent } from "@/shared/agent-button";
import { PanelHeader } from "@/shared/panel";
import type { AgentMenusProps } from "../assistant";
import { PromptInput, Suggestions } from "../assistant";
import { ChatMessages, type ChatRun } from "./chat-messages";
import type { ChatProposal, ChatThread } from "./chat-thread";
import { STARTERS } from "./starters";

type Props = {
	thread: ChatThread;
	agent: "builder" | "improver";
	agentMenus: AgentMenusProps;
	opening: string | null;
	streaming: boolean;
	activity: string | null;
	draft: Flow;
	sendBlockedBy: string | null;
	blank: boolean;
	run: ChatRun;
	shownId: string | null;
	onSend: (text: string) => void;
	onOpen: () => void;
	onStop: () => void;
	onNewChat: () => void;
	onClose: () => void;
	onToggleShown: (messageId: string) => void;
	onApply: (messageId: string, proposal: ChatProposal) => void;
	onDiscard: (messageId: string) => void;
	onRestore: (messageId: string) => void;
	notice?: ReactNode;
	className?: string;
};

export function FlowChatPanel(props: Props) {
	const { thread, agent, streaming, onClose, onNewChat, className } = props;
	const empty = thread.messages.length === 0;
	return (
		<aside
			aria-label={`Chat with the ${builtinAgent(agent).name}`}
			className={cn("flex max-h-full min-h-0 flex-col", className)}
		>
			<Card className="flex h-full min-h-0 flex-col gap-0 py-0 shadow-lg">
				<ChatHead
					agent={agent}
					actions={
						<>
							<Button
								variant="ghost"
								size="icon-sm"
								aria-label="New chat"
								title="New chat"
								disabled={empty && !streaming}
								onClick={onNewChat}
							>
								<SquarePenIcon />
							</Button>
							<Button
								variant="ghost"
								size="icon-sm"
								aria-label="Close"
								title="Close"
								onClick={onClose}
							>
								<XIcon />
							</Button>
						</>
					}
				/>
				{props.run ? <RunChip run={props.run} /> : null}
				{empty ? <ChatEmpty {...props} /> : <ChatMessages {...props} />}
				{props.notice ? (
					<div className="shrink-0 px-3 pt-3">{props.notice}</div>
				) : null}
				<Composer {...props} />
			</Card>
		</aside>
	);
}

const CHAT_JOB: Record<Props["agent"], string> = {
	builder: "Reads this project. Proposes changes to this flow.",
	improver:
		"Reads this project, its runs and their cost. Proposes changes to this flow.",
};

function ChatHead({
	agent,
	actions,
}: {
	agent: Props["agent"];
	actions: ReactNode;
}) {
	const status = useBuiltinAgent(agent);
	return (
		<>
			<PanelHeader
				icon={SparklesIcon}
				kicker="Agent"
				title={builtinAgent(agent).name}
				mono={false}
				className="shrink-0 p-3 pb-2"
				actions={actions}
			/>
			<p className="shrink-0 border-b px-3 pb-2 text-xs text-muted-foreground">
				{status?.problem ?? CHAT_JOB[agent]}
			</p>
		</>
	);
}

function RunChip({ run }: { run: NonNullable<Props["run"]> }) {
	const status = run.status ? runStatusLabel(run.status).toLowerCase() : null;
	return (
		<div className="shrink-0 border-b px-3 py-2">
			<Badge
				variant="outline"
				className="max-w-full"
				title={run.title ? `Open the run: ${run.title}` : "Open the run"}
				render={<Link to="/runs/$runId" params={{ runId: run.id }} />}
			>
				<HistoryIcon aria-hidden="true" />
				<span className="truncate">
					About run <span className="font-mono">{shortRunId(run.id)}</span>
					{status ? ` · ${status}` : null}
				</span>
			</Badge>
		</div>
	);
}

function shortRunId(id: string): string {
	return id.length > 8 ? id.slice(0, 8) : id;
}

function ChatEmpty({
	agent,
	blank,
	run,
	opening,
	sendBlockedBy,
	onOpen,
}: Props) {
	const words =
		agent === "improver"
			? run
				? {
						title: "Improve this flow from a run",
						description:
							"The Improver reads the run, says what went wrong and proposes a change to the flow.",
					}
				: {
						title: "Improve this flow",
						description:
							"Say what must get better. The Improver reads the runs of this flow and proposes a change.",
					}
			: blank
				? {
						title: "Build this flow with an agent",
						description:
							"Say what the flow must do. The Builder reads the project and proposes the steps.",
					}
				: {
						title: "Change this flow with an agent",
						description:
							"Say what to change. The Builder proposes it, and you see it on the canvas first.",
					};
	return (
		<Empty className="min-h-0 flex-1 overflow-y-auto border-0">
			<EmptyHeader>
				<EmptyMedia variant="icon">
					<SparklesIcon />
				</EmptyMedia>
				<EmptyTitle>{words.title}</EmptyTitle>
				<EmptyDescription>{words.description}</EmptyDescription>
			</EmptyHeader>
			{opening ? (
				<EmptyContent>
					<Button
						variant="outline"
						size="sm"
						className="h-auto w-full justify-start py-1.5 text-left whitespace-normal"
						disabled={sendBlockedBy !== null}
						onClick={onOpen}
					>
						{opening}
					</Button>
				</EmptyContent>
			) : null}
		</Empty>
	);
}

function Composer({
	thread,
	agent,
	agentMenus,
	blank,
	run,
	streaming,
	sendBlockedBy,
	onSend,
	onStop,
}: Props) {
	const [text, setText] = useState("");
	const starters =
		agent === "builder" &&
		blank &&
		run === null &&
		thread.messages.length === 0;
	return (
		<div className="flex shrink-0 flex-col gap-2 border-t p-3">
			{starters ? (
				<Suggestions
					items={STARTERS}
					disabled={streaming || sendBlockedBy !== null}
					onPick={onSend}
				/>
			) : null}
			<PromptInput
				label="Message to the agent"
				placeholder={
					agent === "improver"
						? "Example: Find the step that fails most, and fix it."
						: "Example: Each morning, find news on my topic, and ask me before you send it."
				}
				value={text}
				onValueChange={setText}
				onSubmit={(value) => {
					onSend(value);
					setText("");
				}}
				blockedBy={sendBlockedBy}
				answering={streaming}
				onStop={onStop}
				agent={agentMenus}
			/>
		</div>
	);
}
