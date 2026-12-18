import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@nightshift/ui/components/dropdown-menu";
import { InputGroupButton } from "@nightshift/ui/components/input-group";
import { Link } from "@tanstack/react-router";
import {
	BotIcon,
	ChevronDownIcon,
	CpuIcon,
	TriangleAlertIcon,
} from "lucide-react";
import { useState } from "react";
import type { HarnessName } from "@/features/agents";
import { builtinSettingsSearch } from "@/shared/agent-button";
import { type AgentChoice, pickModel, profileModel } from "./agent-choice";
import type { AgentPurpose, DefaultAnswer } from "./agent-options";
import {
	chatRefusal,
	choiceLabel,
	harnessList,
	resolve,
	useAgentOptions,
} from "./agent-options";
import { EffortMenu } from "./effort-menu";
import { GradeTile, useEnergyOf } from "./energy-grade";
import { HarnessModels, OtherModelDialog } from "./harness-models";
import { ProfileGroup } from "./profile-group";

type ChoiceStore = {
	fallback?: DefaultAnswer;
	choice: AgentChoice;
	onChoiceChange: (choice: AgentChoice) => void;
};

export type ModelOptions = {
	label?: string;
	options: readonly {
		value: string;
		label: string;
		hint?: string;
		about?: string;
		group?: string;
	}[];
	value: string | undefined;
	onPick: (value: string | undefined) => void;
	onOther?: () => void;
};

export type AgentMenusProps = {
	purpose: AgentPurpose;
	models?: ModelOptions;
	agents?: boolean;
	effort?: boolean;
} & ChoiceStore;

export function AgentMenus({
	purpose,
	choice,
	onChoiceChange,
	models,
	agents = true,
	effort = true,
	fallback,
}: AgentMenusProps) {
	const modelOn = models?.value !== undefined || !agents;
	const pickedModel = models?.options.find((o) => o.value === models.value);
	const set = (next: AgentChoice) => {
		models?.onPick(undefined);
		onChoiceChange(next);
	};
	const options = useAgentOptions(purpose);
	const now = resolve(choice, options);
	const label = modelOn
		? (pickedModel?.label ?? models?.value ?? "Choose a model")
		: choiceLabel(choice, options.info);
	const refusal = modelOn ? null : chatRefusal(choice, purpose, options);
	const [otherModel, setOtherModel] = useState<HarnessName | null>(null);
	const energy = useEnergyOf()(modelOn ? models?.value : now.model);
	const pick = (harness: HarnessName, model: string) =>
		set(
			pickModel(
				choice,
				{ harness, model },
				now.profile && {
					name: now.profile.name,
					harness: now.profile.harness,
				},
			),
		);
	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger
					render={
						<InputGroupButton
							className="min-w-0 shrink font-normal text-muted-foreground"
							aria-label={`Agent: ${label}. Choose the agent.`}
							title={refusal ?? "Choose the agent that answers"}
						>
							{refusal ? (
								<TriangleAlertIcon className="text-destructive" />
							) : energy ? (
								<GradeTile grade={energy.grade} />
							) : modelOn ? (
								<CpuIcon />
							) : (
								<BotIcon />
							)}
							<span className="truncate">{label}</span>
							<ChevronDownIcon />
						</InputGroupButton>
					}
				/>
				<DropdownMenuContent
					align="start"
					className={models ? "w-[30rem] max-w-[90vw]" : "w-72"}
				>
					{refusal ? (
						<DropdownMenuGroup>
							<DropdownMenuLabel className="font-normal text-destructive">
								{refusal}
							</DropdownMenuLabel>
						</DropdownMenuGroup>
					) : null}
					{agents ? (
						<>
							<ProfileGroup
								choice={choice}
								set={set}
								purpose={purpose}
								options={options}
								now={now}
								off={modelOn}
								fallback={fallback}
							/>
							<DropdownMenuSeparator />
							<DropdownMenuGroup>
								<DropdownMenuLabel>
									{models ? "A harness and its model" : "Model"}
								</DropdownMenuLabel>
								{harnessList(choice, options).map(({ name, added }) => (
									<DropdownMenuSub key={name}>
										<DropdownMenuSubTrigger
											disabled={purpose === "chat" && !options.fits(name)}
										>
											<span className="truncate">
												{options.info(name).label}
												{added ? "" : " (not added)"}
												{purpose === "chat" && !options.fits(name)
													? " (cannot chat)"
													: ""}
											</span>
											{name === now.harness ? (
												<DropdownMenuShortcut className="tracking-normal">
													{now.model}
												</DropdownMenuShortcut>
											) : null}
										</DropdownMenuSubTrigger>
										<DropdownMenuSubContent className="max-h-80 min-w-44">
											<HarnessModels
												harness={name}
												current={name === now.harness ? now.model : null}
												onPick={(model) => pick(name, model)}
												onOther={() => setOtherModel(name)}
											/>
										</DropdownMenuSubContent>
									</DropdownMenuSub>
								))}
								{!now.none && (choice.harness || choice.model) ? (
									<DropdownMenuItem onClick={() => set(profileModel(choice))}>
										Use the profile's model
										{now.profile?.model ? (
											<DropdownMenuShortcut className="tracking-normal">
												{now.profile.model}
											</DropdownMenuShortcut>
										) : null}
									</DropdownMenuItem>
								) : null}
							</DropdownMenuGroup>
						</>
					) : null}
					{models ? (
						<>
							{agents ? <DropdownMenuSeparator /> : null}
							{[...new Set(models.options.map((option) => option.group))].map(
								(group) => (
									<DropdownMenuGroup key={group ?? ""}>
										<DropdownMenuLabel>
											{group ?? models.label ?? "Models"}
										</DropdownMenuLabel>
										<DropdownMenuRadioGroup
											value={fallback?.active ? "" : (models.value ?? "")}
											onValueChange={(next: string) => models.onPick(next)}
										>
											{models.options
												.filter((option) => option.group === group)
												.map((option) => (
													<DropdownMenuRadioItem
														key={option.value}
														value={option.value}
														closeOnClick
														className="items-start"
													>
														<span className="flex min-w-0 flex-1 flex-col">
															<span>{option.label}</span>
															{option.about ? (
																<span className="text-xs text-muted-foreground">
																	{option.about}
																</span>
															) : null}
														</span>
														{option.hint ? (
															<DropdownMenuShortcut className="shrink-0 tracking-normal">
																{option.hint}
															</DropdownMenuShortcut>
														) : null}
													</DropdownMenuRadioItem>
												))}
										</DropdownMenuRadioGroup>
									</DropdownMenuGroup>
								),
							)}
							{models.onOther ? (
								<>
									<DropdownMenuSeparator />
									<DropdownMenuItem onClick={models.onOther}>
										Other model…
									</DropdownMenuItem>
								</>
							) : null}
						</>
					) : null}
					{fallback ? (
						<>
							<DropdownMenuSeparator />
							<DropdownMenuItem
								render={
									<Link
										to="/settings"
										search={builtinSettingsSearch(fallback.agent)}
									/>
								}
							>
								Change the default…
							</DropdownMenuItem>
						</>
					) : null}
				</DropdownMenuContent>
			</DropdownMenu>
			{modelOn || !effort ? null : (
				<EffortMenu choice={choice} set={set} now={now} />
			)}
			{otherModel ? (
				<OtherModelDialog
					harness={otherModel}
					label={options.info(otherModel).label}
					initial={otherModel === now.harness ? now.model : ""}
					onClose={() => setOtherModel(null)}
					onPick={(model) => {
						pick(otherModel, model);
						setOtherModel(null);
					}}
				/>
			) : null}
		</>
	);
}
