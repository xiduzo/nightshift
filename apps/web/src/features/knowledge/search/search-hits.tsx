import { Badge } from "@nightshift/ui/components/badge";
import { Button } from "@nightshift/ui/components/button";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemTitle,
} from "@nightshift/ui/components/item";
import type { KnowledgeHit } from "@/shared/api";
import {
	ageText,
	copyText,
	foldedOf,
	matchText,
	placeText,
	wordsText,
} from "./hit-words";

export function SearchHits({
	hits,
	onOpen,
}: {
	hits: readonly KnowledgeHit[];
	onOpen: (path: string) => void;
}) {
	return (
		<ItemGroup className="gap-2">
			{hits.map((hit) => (
				<SearchHit key={hit.path} hit={hit} onOpen={onOpen} />
			))}
		</ItemGroup>
	);
}

function SearchHit({
	hit,
	onOpen,
}: {
	hit: KnowledgeHit;
	onOpen: (path: string) => void;
}) {
	const facts = [ageText(hit), hit.source, wordsText(hit)].filter(Boolean);
	const { copies, sections } = foldedOf(hit);
	return (
		<Item variant="outline">
			<ItemContent>
				<ItemTitle>
					{hit.title}
					<Badge variant={hit.match === "all" ? "secondary" : "outline"}>
						{matchText(hit)}
					</Badge>
				</ItemTitle>
				<p className="text-xs break-all text-muted-foreground">
					<span className="font-mono">{hit.path}</span>
					{` · ${placeText(hit)}`}
				</p>
				{facts.length > 0 ? (
					<p className="text-xs break-all text-muted-foreground">
						{facts.join(" · ")}
					</p>
				) : null}
				{hit.text ? (
					<p className="max-h-60 overflow-y-auto text-sm whitespace-pre-wrap">
						{hit.text}
					</p>
				) : (
					<ItemDescription>
						{hit.snippet.map((part, index) =>
							part.match ? (
								<mark
									key={`${index}:${part.text}`}
									className="rounded-sm bg-primary/15 px-0.5 text-foreground"
								>
									{part.text}
								</mark>
							) : (
								<span key={`${index}:${part.text}`}>{part.text}</span>
							),
						)}
					</ItemDescription>
				)}
				{sections.map((spot) => (
					<p
						key={`${spot.line}:${spot.page}`}
						className="text-xs text-muted-foreground"
					>
						Also in this file: {placeText(spot)}
					</p>
				))}
				{copies.map((copy) => (
					<p
						key={copy.path}
						className="text-xs break-all text-muted-foreground"
					>
						{copyText(copy)}: <span className="font-mono">{copy.path}</span>
					</p>
				))}
			</ItemContent>
			<ItemActions>
				<Button variant="outline" size="sm" onClick={() => onOpen(hit.path)}>
					Open file
				</Button>
			</ItemActions>
		</Item>
	);
}
