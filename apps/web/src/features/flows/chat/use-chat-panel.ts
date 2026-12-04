import type { Flow } from "@nightshift/flows";
import { type Dispatch, type SetStateAction, useMemo, useState } from "react";
import type { ChatLink } from "./chat-link";
import type { ChatProposal } from "./chat-thread";
import { type ProposalCanvas, proposalCanvas } from "./proposal-canvas";
import { isBlankFlow } from "./starters";

type ShownProposal = { id: string; proposal: ChatProposal };

export type ChatControl = {
	open: boolean;
	setOpen: Dispatch<SetStateAction<boolean>>;
	shownId: string | null;
	setShownId: Dispatch<SetStateAction<string | null>>;
	setShown: Dispatch<SetStateAction<ShownProposal | null>>;
};

export function useChatPanel(
	draft: Flow,
	{ openAtStart, link }: { openAtStart: boolean; link?: ChatLink },
) {
	const [open, setOpen] = useState(
		() => link !== undefined || (openAtStart && isBlankFlow(draft)),
	);
	const [shownId, setShownId] = useState<string | null>(null);
	const [shown, setShown] = useState<ShownProposal | null>(null);
	const visible =
		open && shown !== null && shown.id === shownId ? shown.proposal : null;
	const preview: ProposalCanvas | null = useMemo(
		() => (visible ? proposalCanvas(draft, visible.proposal.flow) : null),
		[visible, draft],
	);
	const control: ChatControl = {
		open,
		setOpen,
		shownId,
		setShownId,
		setShown,
	};
	return {
		open,
		toggle: () => setOpen((current) => !current),
		preview,
		hidePreview: () => setShownId(null),
		control,
	};
}
