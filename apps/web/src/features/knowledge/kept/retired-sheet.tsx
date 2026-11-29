import { scopeWords } from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemTitle,
} from "@nightshift/ui/components/item";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@nightshift/ui/components/sheet";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { ArchiveIcon } from "lucide-react";
import { ErrorAlert } from "@/shared/failure";
import { knowledgeQueries } from "../queries";
import type { ScopeFlows } from "../scope";
import { keptByLine, retiredLine } from "./kept-words";
import type { KeptNotes } from "./use-kept-notes";

/** The notes a person retired, in a sheet beside the kept ones, each with Restore. */
export function RetiredSheet({
	projectId,
	open,
	onClose,
	scopeFlows,
	kept,
}: {
	projectId: string;
	open: boolean;
	onClose: () => void;
	scopeFlows: ScopeFlows;
	kept: KeptNotes;
}) {
	const retired = useQuery({
		...knowledgeQueries.retired(projectId),
		enabled: open,
	});
	const notes = retired.data ?? [];
	return (
		<Sheet open={open} onOpenChange={(next) => !next && onClose()}>
			<SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
				<SheetHeader>
					<SheetTitle>Retired notes</SheetTitle>
					<SheetDescription>
						Agents do not get these notes. Restore a note to give it to them
						again.
					</SheetDescription>
				</SheetHeader>
				<div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4">
					{retired.error ? (
						<ErrorAlert
							title="The retired notes did not load"
							error={retired.error}
						/>
					) : retired.isLoading ? (
						<Skeleton className="h-24 w-full" />
					) : notes.length === 0 ? (
						<Empty className="border">
							<EmptyHeader>
								<EmptyMedia variant="icon">
									<ArchiveIcon aria-hidden="true" />
								</EmptyMedia>
								<EmptyTitle>No retired notes</EmptyTitle>
								<EmptyDescription>
									A note that you retire shows here. You can restore it.
								</EmptyDescription>
							</EmptyHeader>
						</Empty>
					) : (
						<ItemGroup className="gap-2">
							{notes.map((note) => (
								<Item
									key={`${note.file}:${note.id}`}
									variant="outline"
									role="listitem"
								>
									<ItemContent>
										<ItemTitle className="line-clamp-none font-normal whitespace-pre-wrap">
											{note.text}
										</ItemTitle>
										<ItemDescription className="line-clamp-none">
											{[
												`Applied to: ${scopeWords(note.scope, scopeFlows.flows)}`,
												keptByLine(note),
												retiredLine(note),
											]
												.filter(Boolean)
												.join(" · ")}
										</ItemDescription>
									</ItemContent>
									{note.mayDecide ? (
										<ItemActions>
											<Button
												size="sm"
												variant="outline"
												disabled={
													kept.restoring?.file === note.file &&
													kept.restoring.id === note.id
												}
												onClick={() => kept.restore(note)}
											>
												Restore note
											</Button>
										</ItemActions>
									) : null}
								</Item>
							))}
						</ItemGroup>
					)}
				</div>
			</SheetContent>
		</Sheet>
	);
}
