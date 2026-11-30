import { useEffect, useState } from "react";
import type { RevisionOnCanvas } from "./revisions-sheet";

export function useRevisionView({
	revisionLink,
	onRevisionLinkUsed,
}: {
	revisionLink: string | undefined;
	onRevisionLinkUsed: (() => void) | undefined;
}) {
	const [revisionsOpen, setRevisionsOpen] = useState(
		revisionLink !== undefined,
	);
	const [openRevision, setOpenRevision] = useState<string | null>(
		revisionLink ?? null,
	);
	const [shownRevision, setShownRevision] = useState<RevisionOnCanvas | null>(
		null,
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once, at the start.
	useEffect(() => {
		if (revisionLink !== undefined) onRevisionLinkUsed?.();
	}, []);
	return {
		revisionsOpen,
		setRevisionsOpen,
		openRevision,
		setOpenRevision,
		shownRevision,
		setShownRevision,
	};
}
