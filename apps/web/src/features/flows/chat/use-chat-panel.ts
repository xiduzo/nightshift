import type { Flow } from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import {
	type ComponentProps,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";
import { runQueries } from "@/features/runs/flows-port";
import { type FlowAssistant, replaceDraft, useBuiltinPick } from "../assistant";
import { type ChatLink, linkEntry } from "./chat-link";
import type { FlowChatPanel } from "./chat-panel";
import {
	chatAgent,
	restorePoint,
	startedBy,
	threadOpening,
} from "./chat-thread";
import { type ProposalCanvas, proposalCanvas } from "./proposal-canvas";
import { isBlankFlow } from "./starters";
import { useFlowChat } from "./use-flow-chat";

const SEND_BLOCKED = "Fix the fields marked in the issues first.";

export function useChatPanel(
	assistant: FlowAssistant,
	{
		savable,
		openAtStart,
		link,
		onLinkUsed,
	}: {
		savable: boolean;
		openAtStart: boolean;
		link?: ChatLink;
		onLinkUsed?: () => void;
	},
) {
	const { projectId, flowName, flow: draft } = assistant;
	const chat = useFlowChat(projectId, flowName);
	const [open, setOpen] = useState(
		() => link !== undefined || (openAtStart && isBlankFlow(assistant.flow)),
	);
	const [shownId, setShownId] = useState<string | null>(null);

	const start = useRef({ link, onLinkUsed, chat, assistant, savable });
	start.current = { link, onLinkUsed, chat, assistant, savable };
	useEffect(() => {
		const timer = setTimeout(() => {
			const { link, onLinkUsed, chat, assistant, savable } = start.current;
			if (!link) return;
			const entry = linkEntry(link);
			const runId = link.kind === "run" ? link.runId : undefined;
			const asked =
				chat.thread.entry === entry &&
				chat.thread.runId === runId &&
				chat.thread.messages.length > 0;
			if (entry && !asked) {
				chat.start(
					startedBy(entry, {
						...(runId ? { runId } : {}),
						...(link.kind === "run" && link.saving
							? { saving: link.saving }
							: {}),
						...(link.kind === "run" && link.move ? { move: link.move } : {}),
					}),
					savable ? assistant.flow : undefined,
				);
			}
			onLinkUsed?.();
		}, 0);
		return () => clearTimeout(timer);
	}, []);

	const runId = chat.thread.runId;
	const run = useQuery({
		...runQueries.get(runId ?? ""),
		enabled: runId !== undefined,
	});

	const runLink = useMemo(
		() =>
			runId
				? {
						id: runId,
						status: run.data?.status,
						title: run.data?.title,
						steps: run.data?.steps,
					}
				: null,
		[runId, run.data],
	);

	const shown = useMemo(() => {
		if (!open || shownId === null) return null;
		const message = chat.thread.messages.find(
			(candidate) => candidate.id === shownId,
		);
		return message?.role === "agent" && message.proposal?.status === "open"
			? message.proposal
			: null;
	}, [open, shownId, chat.thread]);

	const preview: ProposalCanvas | null = useMemo(
		() => (shown ? proposalCanvas(draft, shown.proposal.flow) : null),
		[shown, draft],
	);

	const agent = chatAgent(chat.thread);
	const pick = useBuiltinPick(agent);
	const { modelAnswer: _, ...picked } = pick.request;

	const send = (text: string) => {
		chat.send(text, draft, picked);
		setShownId(null);
	};

	const panel: ComponentProps<typeof FlowChatPanel> = {
		thread: chat.thread,
		agent,
		agentMenus: pick.menus,
		opening:
			chat.thread.messages.length === 0 ? threadOpening(chat.thread) : null,
		streaming: chat.streaming,
		activity: chat.activity,
		draft,
		blank: isBlankFlow(draft),
		run: runLink,
		sendBlockedBy: savable ? null : SEND_BLOCKED,
		shownId: shown ? shownId : null,
		onSend: send,
		onOpen: () => {
			chat.open(draft, picked);
			setShownId(null);
		},
		onStop: chat.stop,
		onNewChat: () => {
			chat.reset();
			pick.reset();
			setShownId(null);
		},
		onClose: () => setOpen(false),
		onToggleShown: (id) =>
			setShownId((current) => (current === id ? null : id)),
		onApply: (id, proposal) => {
			setShownId(null);
			chat.markProposal(id, "applied");
			replaceDraft(
				assistant,
				proposal.proposal.flow,
				"Change applied. Save the flow to keep it.",
				() => chat.markProposal(id, "open"),
			);
		},
		onDiscard: (id) => {
			setShownId(null);
			chat.markProposal(id, "discarded");
		},
		onRestore: (id) => {
			const point = restorePoint(chat.thread, id);
			if (!point) return;
			let before: Flow;
			try {
				before = JSON.parse(point.baseJson) as Flow;
			} catch {
				toast.error("This point of the chat cannot be restored.");
				return;
			}
			setShownId(null);
			for (const applied of point.applied) chat.markProposal(applied, "open");
			replaceDraft(
				assistant,
				before,
				"Flow restored. Save the flow to keep it.",
				() => {
					for (const applied of point.applied)
						chat.markProposal(applied, "applied");
				},
			);
		},
	};

	return {
		open,
		toggle: () => setOpen((current) => !current),
		preview,
		hidePreview: () => setShownId(null),
		panel,
	};
}
