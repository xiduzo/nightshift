import { Badge } from "@nightshift/ui/components/badge";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { BookOpenIcon, SparklesIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import type { StepSummary } from "@/shared/api";
import { type Source, spotOf } from "../story";

type SourceUse = { source: Source; steps: StepSummary[] };
type Learned = { step: StepSummary; note: string };

export function usedSources(steps: StepSummary[]): SourceUse[] {
	const byPath = new Map<string, SourceUse>();
	for (const step of steps) {
		for (const source of step.sources ?? []) {
			const use = byPath.get(source.path);
			if (!use) {
				byPath.set(source.path, { source, steps: [step] });
				continue;
			}
			if (source.read && !use.source.read) use.source = source;
			if (!use.steps.includes(step)) use.steps.push(step);
		}
	}
	return [...byPath.values()];
}

function nameOf(path: string): string {
	const file = path.split("/").at(-1) ?? path;
	return file.replace(/\.(md|mdx|txt)$/i, "");
}

export function KnowledgeBody({
	uses,
	learned,
	onShowStep,
}: {
	uses: SourceUse[];
	learned: Learned[];
	onShowStep: (stepId: string) => void;
}) {
	return (
		<>
			{uses.length > 0 ? (
				<Group label="Sources">
					{uses.map(({ source, steps }) => {
						const spot = spotOf(source);
						return (
							<Item key={source.path} variant="muted" size="sm">
								<ItemMedia variant="icon">
									<BookOpenIcon aria-hidden="true" />
								</ItemMedia>
								<ItemContent className="min-w-0">
									<ItemTitle className="w-full min-w-0">
										<span className="truncate" title={source.path}>
											{nameOf(source.path)}
										</span>
									</ItemTitle>
									<ItemDescription className="text-xs">
										<StepLinks steps={steps} onShowStep={onShowStep} />
										{spot ? <> · {spot}</> : null}
									</ItemDescription>
								</ItemContent>
								<ItemActions>
									<Badge variant={source.read ? "secondary" : "outline"}>
										{source.read ? "Read" : "Found"}
									</Badge>
								</ItemActions>
							</Item>
						);
					})}
				</Group>
			) : null}
			{learned.length > 0 ? (
				<Group label="Learned">
					{learned.map(({ step, note }, index) => (
						<Item key={`${step.id}-${index}`} variant="muted" size="sm">
							<ItemMedia variant="icon">
								<SparklesIcon
									className="text-status-running"
									aria-hidden="true"
								/>
							</ItemMedia>
							<ItemContent className="min-w-0">
								<ItemTitle className="line-clamp-2">{note}</ItemTitle>
								<ItemDescription className="text-xs">
									<StepLinks steps={[step]} onShowStep={onShowStep} /> ·
									proposed
								</ItemDescription>
							</ItemContent>
						</Item>
					))}
				</Group>
			) : null}
		</>
	);
}

function Group({ label, children }: { label: string; children: ReactNode }) {
	return (
		<section aria-label={label} className="flex flex-col gap-1.5 pb-3">
			<h3 className="text-xs text-muted-foreground">{label}</h3>
			<ItemGroup className="gap-1.5">{children}</ItemGroup>
		</section>
	);
}

function StepLinks({
	steps,
	onShowStep,
}: {
	steps: StepSummary[];
	onShowStep: (stepId: string) => void;
}) {
	return steps.map((step, index) => (
		<Fragment key={step.id}>
			{index > 0 ? ", " : null}
			<button
				type="button"
				className="rounded-sm font-mono underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
				onClick={() => onShowStep(step.id)}
			>
				{step.nodeId}
			</button>
		</Fragment>
	));
}
