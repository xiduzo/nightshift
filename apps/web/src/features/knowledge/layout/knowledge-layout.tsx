import { hasEnded } from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { useMatchRoute } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import {
	createContext,
	type ReactNode,
	useContext,
	useId,
	useState,
} from "react";
import { ProjectPage } from "@/features/projects";
import type { Knowledge } from "@/shared/api";
import { ErrorAlert } from "@/shared/failure";
import { PageHeading } from "@/shared/page";
import { knowledgeQueries } from "../queries";
import { KnowledgeFileSheet } from "./knowledge-file-sheet";
import { INSIDE_PAGES, KNOWLEDGE_PAGES, LOOK_INSIDE } from "./knowledge-nav";
import { type EditedSource, SourceDialog } from "./source-dialog";
import { type Review, useReview } from "./use-review";

const SYNCING_POLL_MS = 3_000;

type KnowledgeShared = {
	projectId: string;
	knowledge: Knowledge;
	review: Review;
	openFile: (path: string) => void;
	addSource: (() => void) | undefined;
	editSource: (source: EditedSource) => void;
};

const KnowledgeContext = createContext<KnowledgeShared | null>(null);

export function useKnowledge(): KnowledgeShared {
	const shared = useContext(KnowledgeContext);
	if (!shared) throw new Error("useKnowledge needs a KnowledgeLayout");
	return shared;
}

export function KnowledgeLayout({
	projectId,
	children,
}: {
	projectId: string;
	children: ReactNode;
}) {
	const matchRoute = useMatchRoute();
	const params = { projectId };
	const menuOf = (pages: typeof KNOWLEDGE_PAGES, current: string | null) =>
		pages.map((page) => ({
			label: page.label,
			icon: page.icon,
			link: { to: page.to, params },
			current: page.label === current,
		}));
	const home = { to: "/projects/$projectId/knowledge", params } as const;
	const inside = INSIDE_PAGES.find((page) =>
		matchRoute({ to: page.to, params }),
	);
	const settings = matchRoute({
		to: "/projects/$projectId/knowledge/settings",
		params,
	});
	return (
		<ProjectPage
			projectId={projectId}
			trail={
				inside
					? [
							{ label: "Knowledge", link: home },
							{
								label: LOOK_INSIDE,
								link: { to: "/projects/$projectId/knowledge/notes", params },
							},
							{
								label: inside.label,
								menu: menuOf(INSIDE_PAGES, inside.label),
							},
						]
					: settings
						? [
								{ label: "Knowledge", link: home },
								{
									label: "Settings",
									menu: menuOf(KNOWLEDGE_PAGES, "Settings"),
								},
							]
						: [
								{
									label: "Knowledge",
									menu: menuOf(KNOWLEDGE_PAGES, "Overview"),
								},
							]
			}
		>
			{() => (
				<KnowledgeLoader projectId={projectId}>{children}</KnowledgeLoader>
			)}
		</ProjectPage>
	);
}

function KnowledgeLoader({
	projectId,
	children,
}: {
	projectId: string;
	children: ReactNode;
}) {
	const knowledge = useQuery({
		...knowledgeQueries.get(projectId),
		refetchInterval: (query) =>
			query.state.data?.syncs.some(
				(sync) => sync.lastRun !== null && !hasEnded(sync.lastRun.status),
			)
				? SYNCING_POLL_MS
				: false,
	});
	if (knowledge.error) {
		return (
			<ErrorAlert title="Your knowledge did not load" error={knowledge.error} />
		);
	}
	if (!knowledge.data) {
		return (
			<div className="flex flex-col gap-2">
				<Skeleton className="h-9 w-72" />
				<Skeleton className="h-56 w-full" />
			</div>
		);
	}
	return (
		<KnowledgeProvider projectId={projectId} knowledge={knowledge.data}>
			{children}
		</KnowledgeProvider>
	);
}

function KnowledgeProvider({
	projectId,
	knowledge,
	children,
}: {
	projectId: string;
	knowledge: Knowledge;
	children: ReactNode;
}) {
	const review = useReview(projectId);
	const [open, setOpen] = useState<string | null>(null);
	const [dialog, setDialog] = useState<EditedSource | "new" | null>(null);
	const [shown, setShown] = useState<EditedSource | null>(null);
	const openDialog = (source: EditedSource | "new") => {
		setShown(source === "new" ? null : source);
		setDialog(source);
	};
	return (
		<KnowledgeContext.Provider
			value={{
				projectId,
				knowledge,
				review,
				openFile: setOpen,
				addSource: knowledge.can.save ? () => openDialog("new") : undefined,
				editSource: openDialog,
			}}
		>
			{children}
			<KnowledgeFileSheet
				projectId={projectId}
				path={open}
				onClose={() => setOpen(null)}
			/>
			<SourceDialog
				open={dialog !== null}
				onOpenChange={(next) => {
					if (!next) setDialog(null);
				}}
				projectId={projectId}
				edited={shown}
				shared={knowledge.shared}
				schedules={knowledge.can.schedules}
				startRuns={knowledge.can.startRuns}
			/>
		</KnowledgeContext.Provider>
	);
}

export function AddSourceButton() {
	const { addSource } = useKnowledge();
	if (!addSource) return null;
	return (
		<Button onClick={addSource}>
			<PlusIcon data-icon="inline-start" />
			Add source
		</Button>
	);
}

export function KnowledgeSection({
	title,
	description,
	actions,
	children,
}: {
	title: string;
	description: string;
	actions?: ReactNode;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<section aria-labelledby={id} className="flex flex-col gap-6">
			<PageHeading
				id={id}
				title={title}
				description={description}
				actions={actions}
			/>
			{children}
		</section>
	);
}
