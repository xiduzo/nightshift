import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuTrigger,
} from "@nightshift/ui/components/dropdown-menu";
import { InputGroupButton } from "@nightshift/ui/components/input-group";
import { cn } from "@nightshift/ui/lib/utils";
import { ChevronDownIcon } from "lucide-react";
import { EFFORTS } from "@/features/agents";
import type { Effort } from "@/shared/api";
import type { AgentChoice } from "./agent-choice";
import type { resolve } from "./agent-options";

const NO_EFFORT = ":default";

const EFFORT_ENERGY: Record<Effort, number> = {
	low: 0.4,
	medium: 1,
	high: 2.5,
	xhigh: 4,
	max: 6,
};

const BARS: Record<Effort, number> = {
	low: 1,
	medium: 2,
	high: 3,
	xhigh: 4,
	max: 4,
};

const WHAT: Record<Effort, string> = {
	low: "quick answers",
	medium: "the usual",
	high: "checks more before it answers",
	xhigh: "checks much more",
	max: "checks the most",
};

function tone(effort: Effort): string {
	const factor = EFFORT_ENERGY[effort];
	return factor <= 1
		? "bg-outcome-green"
		: factor < 5
			? "bg-outcome-amber"
			: "bg-outcome-orange";
}

function EffortBars({ effort }: { effort: Effort | undefined }) {
	const lit = effort ? BARS[effort] : 0;
	return (
		<span aria-hidden="true" className="flex h-3.5 shrink-0 items-end gap-px">
			{[0, 1, 2, 3].map((bar) => (
				<span
					key={bar}
					className={cn(
						"w-[3px] rounded-[1px]",
						bar < lit && effort ? tone(effort) : "bg-muted-foreground/30",
					)}
					style={{ height: `${40 + bar * 20}%` }}
				/>
			))}
		</span>
	);
}

function energyLine(effort: Effort): string {
	const factor = EFFORT_ENERGY[effort];
	return factor === 1
		? `1× energy · ${WHAT[effort]}`
		: `≈ ${factor}× energy · ${WHAT[effort]}`;
}

export function EffortMenu({
	choice,
	set,
	now,
}: {
	choice: AgentChoice;
	set: (choice: AgentChoice) => void;
	now: ReturnType<typeof resolve>;
}) {
	const fromProfile = !now.none && now.profile?.effort;
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<InputGroupButton
						className="shrink-0 font-normal text-muted-foreground"
						disabled={now.locked}
						aria-label={`Effort: ${now.effort ?? "model default"}. Choose the effort.`}
						title="Choose how hard the agent thinks"
					>
						<EffortBars effort={now.effort} />
						{now.effort ?? "Effort"}
						<ChevronDownIcon />
					</InputGroupButton>
				}
			/>
			<DropdownMenuContent align="start" className="w-80">
				<DropdownMenuGroup>
					<DropdownMenuLabel>
						{now.model ? `Effort for ${now.model}` : "Effort"}
					</DropdownMenuLabel>
					<DropdownMenuRadioGroup
						value={choice.effort ?? NO_EFFORT}
						onValueChange={(next: string) => {
							const effort = next === NO_EFFORT ? undefined : (next as Effort);
							const base: AgentChoice = now.usesHelp
								? now.profile
									? { profile: now.profile.name }
									: {}
								: { ...choice };
							const { effort: _, ...rest } = base;
							set(effort ? { ...rest, effort } : rest);
						}}
					>
						<DropdownMenuRadioItem value={NO_EFFORT} closeOnClick>
							<EffortBars effort={undefined} />
							{fromProfile ? "From the profile" : "Model default"}
							{fromProfile ? (
								<DropdownMenuShortcut className="tracking-normal">
									{fromProfile}
								</DropdownMenuShortcut>
							) : null}
						</DropdownMenuRadioItem>
						{EFFORTS.map((value) => (
							<DropdownMenuRadioItem key={value} value={value} closeOnClick>
								<EffortBars effort={value} />
								<span className="flex min-w-0 flex-col">
									<span>{value}</span>
									<span
										className={cn(
											"text-xs",
											EFFORT_ENERGY[value] > 1
												? "text-outcome-amber"
												: "text-muted-foreground",
										)}
									>
										{energyLine(value)}
									</span>
								</span>
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<DropdownMenuLabel className="font-normal">
						Your pick stays for this place. Settings sets the default for every
						agent.
					</DropdownMenuLabel>
				</DropdownMenuGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
