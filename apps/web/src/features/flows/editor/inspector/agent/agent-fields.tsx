import type {
	AgentNode,
	AgentProfile,
	Flow,
	NodeOption,
} from "@nightshift/flows";
import { Badge } from "@nightshift/ui/components/badge";
import { Button } from "@nightshift/ui/components/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@nightshift/ui/components/collapsible";
import {
	NativeSelect,
	NativeSelectOption,
} from "@nightshift/ui/components/native-select";
import { useQuery } from "@tanstack/react-query";
import {
	ChevronDownIcon,
	SlashSquareIcon,
	TextIcon,
	TriangleAlertIcon,
} from "lucide-react";
import { useId, useState } from "react";
import {
	EFFORTS,
	HARNESSES,
	type HarnessName,
	harnessInfo,
	ModelCombobox,
	PERMISSION_MODES,
	permissionLabel,
	switchHarness,
	useCustomAgents,
} from "@/features/agents";
import { settingsQueries } from "@/features/settings";
import type { Effort, PermissionMode } from "@/shared/api";
import { gradeOfModel } from "@/shared/energy";
import { SkillCombobox } from "../access";
import {
	ChoiceField,
	Field,
	InspectorSection,
	Note,
	withOptional,
} from "../form";
import { AgentOutcomeSection } from "../outcomes";
import { TemplateField } from "../template";
import { CascadeSection } from "./cascade-fields";
import { withoutField } from "./model-defaults";
import { backupsWithProfile } from "./profile-backups";
import { useProfileLeaves } from "./profile-leaves";
import {
	ProfileBackupsField,
	type ProfileChoice,
	ProfileSelect,
	profileOnDevice,
	profileProblem,
	useAgentProfiles,
} from "./profile-select";

function pickProfile(
	node: AgentNode,
	next: ProfileChoice<AgentProfile> | undefined,
	before: AgentProfile | undefined,
): AgentNode {
	const {
		profile: _profile,
		device,
		harness,
		model,
		effort,
		permissionMode,
		fallbacks,
		...rest
	} = node;
	if (next) {
		const backups = backupsWithProfile(fallbacks, next.ref);
		return {
			...rest,
			profile: next.ref,
			...(backups ? { fallbacks: backups } : {}),
		};
	}
	const kept: AgentNode = {
		...rest,
		...(device !== undefined ? { device } : {}),
		harness: harness ?? before?.harness ?? "claude-code",
		model: model ?? before?.model ?? harnessInfo("claude-code").defaultModel,
		permissionMode: permissionMode ?? before?.permissionMode ?? "auto",
	};
	const keptEffort = effort ?? before?.effort;
	if (keptEffort !== undefined) kept.effort = keptEffort;
	return kept;
}

export function useProfile(projectId: string, node: AgentNode) {
	const found = useAgentProfiles(projectId, node.profile);
	return {
		choices: found.choices,
		chosen: found.chosen,
		profile: found.chosen?.profile,
		problem: profileProblem(found),
	};
}

const TASK_KINDS = [
	{ value: "prompt", label: "Prompt", icon: <TextIcon /> },
	{ value: "skill", label: "Skill", icon: <SlashSquareIcon /> },
] as const;

function gradeWords(
	model: string | undefined,
	figures: Parameters<typeof gradeOfModel>[1] | undefined,
	sizes: Parameters<typeof gradeOfModel>[2],
): string | null {
	if (!model || !figures) return null;
	const graded = gradeOfModel(model, figures, sizes);
	return graded
		? `Energy grade ${graded.grade}: ≈ ${graded.wh} Wh per 1,000 output tokens.`
		: null;
}

export function AgentFields({
	projectId,
	flowName,
	flow,
	node,
	onChange,
	onRenameOutcome,
	onRemoveOutcome,
	onSetOutcomes,
}: {
	projectId: string;
	flowName: string;
	flow: Flow;
	node: AgentNode;
	onChange: (change: (node: AgentNode) => AgentNode) => void;
	onRenameOutcome: (index: number, name: string) => string | null;
	onRemoveOutcome: (index: number) => void;
	onSetOutcomes: (outcomes: NodeOption[] | undefined) => void;
}) {
	const id = useId();
	const { choices, chosen, profile, problem } = useProfile(projectId, node);
	const values = useQuery({
		...settingsQueries.get(),
		staleTime: 60_000,
		meta: { quietErrors: true },
	}).data?.values;
	const figures = values?.energyFigures;
	const sizes = values?.modelSizes;
	const leaves = useProfileLeaves(
		projectId,
		flowName,
		node.id,
		node.profile?.profile,
	);
	const customAgents = useCustomAgents();
	const info = (name: HarnessName) => harnessInfo(name, customAgents);
	const harnessName: HarnessName =
		node.harness ?? profile?.harness ?? "claude-code";
	const harness = info(harnessName);
	const harnessOptions = [
		...HARNESSES.map(({ value, label }) => ({ value, label })),
		...customAgents.map((agent) => info(`acp:${agent.slug}`)),
		...(node.harness?.startsWith("acp:") &&
		!customAgents.some((a) => `acp:${a.slug}` === node.harness)
			? [info(node.harness)]
			: []),
	];
	const fromProfile = (value: string) => `From the profile (${value})`;
	const [taskKind, setTaskKind] = useState<"prompt" | "skill">(
		node.skill === undefined ? "prompt" : "skill",
	);

	const runSettings = (
		<>
			<Field
				id={`${id}-harness`}
				label={
					<>
						Harness
						{node.profile !== undefined && node.harness !== undefined ? (
							<OverrideBadge />
						) : null}
					</>
				}
				hint={harness.note}
			>
				<NativeSelect
					id={`${id}-harness`}
					value={node.harness ?? ""}
					aria-describedby={`${id}-harness-hint`}
					onChange={(event) => {
						const next = event.target.value as HarnessName | "";
						onChange((current) =>
							next === ""
								? withoutField(current, "harness")
								: switchHarness(current, next, customAgents),
						);
					}}
				>
					{node.profile !== undefined ? (
						<NativeSelectOption value="">
							{fromProfile(profile ? info(profile.harness).label : "unknown")}
						</NativeSelectOption>
					) : null}
					{harnessOptions.map(({ value, label }) => (
						<NativeSelectOption key={value} value={value}>
							{label}
						</NativeSelectOption>
					))}
				</NativeSelect>
			</Field>

			<div className="grid grid-cols-2 gap-3">
				<Field
					id={`${id}-model`}
					label={
						<>
							Model
							{node.profile !== undefined && node.model !== undefined ? (
								<OverrideBadge />
							) : null}
						</>
					}
				>
					<ModelCombobox
						id={`${id}-model`}
						harness={harnessName}
						value={node.model ?? ""}
						placeholder={
							node.profile !== undefined ? profile?.model : harness.defaultModel
						}
						invalid={node.profile === undefined && !node.model?.trim()}
						onChange={(model) =>
							onChange((current) =>
								model === "" && current.profile !== undefined
									? withoutField(current, "model")
									: { ...current, model },
							)
						}
					/>
				</Field>
				<Field
					id={`${id}-effort`}
					label={
						<>
							Effort
							{node.profile !== undefined && node.effort !== undefined ? (
								<OverrideBadge />
							) : null}
						</>
					}
				>
					<NativeSelect
						id={`${id}-effort`}
						value={node.effort ?? ""}
						onChange={(event) => {
							const effort = (event.target.value || undefined) as
								| Effort
								| undefined;
							onChange((current) =>
								effort === undefined
									? withoutField(current, "effort")
									: { ...current, effort },
							);
						}}
					>
						<NativeSelectOption value="">
							{profile
								? fromProfile(profile.effort ?? "model default")
								: "Model default"}
						</NativeSelectOption>
						{EFFORTS.map((value) => (
							<NativeSelectOption key={value} value={value}>
								{value}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</Field>
			</div>

			<Field
				id={`${id}-permission`}
				label={
					<>
						Permission mode
						{node.profile !== undefined && node.permissionMode !== undefined ? (
							<OverrideBadge />
						) : null}
					</>
				}
			>
				<NativeSelect
					id={`${id}-permission`}
					value={node.permissionMode ?? ""}
					aria-invalid={
						node.profile === undefined && node.permissionMode === undefined
							? true
							: undefined
					}
					onChange={(event) => {
						const permissionMode = event.target.value as PermissionMode | "";
						onChange((current) =>
							permissionMode === ""
								? withoutField(current, "permissionMode")
								: { ...current, permissionMode },
						);
					}}
				>
					{node.profile !== undefined ? (
						<NativeSelectOption value="">
							{fromProfile(
								profile ? permissionLabel(profile.permissionMode) : "unknown",
							)}
						</NativeSelectOption>
					) : node.permissionMode === undefined ? (
						<NativeSelectOption value="" disabled>
							Pick a permission mode
						</NativeSelectOption>
					) : null}
					{PERMISSION_MODES.map(({ value, label }) => (
						<NativeSelectOption key={value} value={value}>
							{label}
						</NativeSelectOption>
					))}
				</NativeSelect>
				{(node.permissionMode ?? profile?.permissionMode) ===
				"bypassPermissions" ? (
					<p className="flex items-start gap-1.5 text-xs text-status-waiting">
						<TriangleAlertIcon
							className="mt-px size-3.5 shrink-0"
							aria-hidden="true"
						/>
						The agent runs every tool, shell commands included, without asking.
					</p>
				) : null}
			</Field>
		</>
	);
	const overrides = [
		node.harness,
		node.model,
		node.effort,
		node.permissionMode,
	].filter((value) => value !== undefined).length;

	return (
		<>
			<InspectorSection title="Agent" tab="setup">
				{node.cascade !== undefined ? (
					<Note>
						The tiers of the cascade choose the agent and its computer.
					</Note>
				) : null}
				<Field
					id={`${id}-profile`}
					className={node.cascade !== undefined ? "hidden" : undefined}
					label="Profile"
					error={problem}
					hint={[
						chosen
							? chosen.thisDevice
								? `This node runs on this computer with ${profileOnDevice(chosen)}. You can override a setting for this node only.`
								: `This node runs on ${chosen.deviceName} with ${profileOnDevice(chosen)}. To change the profile, open Night Shift on ${chosen.deviceName}.`
							: "The node runs on the computer of the profile. Without a profile, set the harness, model and permission mode below.",
						gradeWords(chosen?.profile?.model, figures, sizes),
						leaves.best?.sentence,
					]
						.filter(Boolean)
						.join(" ")}
				>
					<ProfileSelect
						id={`${id}-profile`}
						value={node.profile}
						choices={choices}
						invalid={problem !== null}
						none="None: set it on this node"
						label={(p) =>
							[
								info(p.harness).label,
								p.model,
								figures
									? gradeOfModel(p.model, figures, sizes)?.grade
									: undefined,
								leaves.of(p.id)?.short,
							]
								.filter(Boolean)
								.join(" · ")
						}
						onPick={(next) =>
							onChange((current) => pickProfile(current, next, profile))
						}
					/>
				</Field>

				{node.cascade === undefined && node.profile !== undefined ? (
					<ProfileBackupsField
						id={`${id}-backups`}
						profile={node.profile}
						fallbacks={node.fallbacks}
						choices={choices}
						onChange={(fallbacks) =>
							onChange((current) =>
								withOptional(current, "fallbacks", fallbacks),
							)
						}
					/>
				) : null}

				{node.cascade !== undefined ? null : node.profile !== undefined ? (
					<Collapsible
						defaultOpen={overrides > 0}
						className="flex flex-col gap-4"
					>
						<CollapsibleTrigger
							render={
								<Button
									variant="ghost"
									size="sm"
									className="group/trigger -ml-2 w-fit text-muted-foreground"
								/>
							}
						>
							<ChevronDownIcon
								data-icon="inline-start"
								className="-rotate-90 transition-transform group-data-[panel-open]/trigger:rotate-0 motion-reduce:transition-none"
							/>
							Override for this node
							{overrides > 0 ? (
								<Badge variant="secondary" className="tabular-nums">
									{overrides}
								</Badge>
							) : null}
						</CollapsibleTrigger>
						<CollapsibleContent className="flex flex-col gap-4">
							{runSettings}
						</CollapsibleContent>
					</Collapsible>
				) : (
					runSettings
				)}

				<Field
					id={`${id}-session`}
					label="Session on a later visit"
					hint={
						node.session === "fresh"
							? "A retry starts again with only the task."
							: "A retry continues where the agent stopped, with everything it knew."
					}
				>
					<NativeSelect
						id={`${id}-session`}
						value={node.session}
						aria-describedby={`${id}-session-hint`}
						onChange={(event) => {
							const session = event.target.value as AgentNode["session"];
							onChange((current) => ({ ...current, session }));
						}}
					>
						<NativeSelectOption value="fresh">Fresh session</NativeSelectOption>
						<NativeSelectOption value="resume">
							Resume the last session
						</NativeSelectOption>
					</NativeSelect>
				</Field>
			</InspectorSection>

			<InspectorSection title="Task">
				<ChoiceField
					id={`${id}-task`}
					label="The agent gets"
					hint={
						taskKind === "prompt"
							? "A prompt that you write."
							: `A skill that ${harness.label} already has, with optional arguments.`
					}
					value={taskKind}
					choices={TASK_KINDS}
					onChange={(next) => {
						setTaskKind(next);
						if (next === "prompt")
							onChange((current) => withOptional(current, "skill", undefined));
					}}
				/>

				{taskKind === "prompt" ? (
					<TemplateField
						id={`${id}-prompt`}
						language="markdown"
						label="Prompt"
						hint="Tell the agent what to do."
						flow={flow}
						nodeId={node.id}
						value={node.prompt}
						invalid={node.prompt.trim() === ""}
						placeholder="Find the news on {{topic}}, then report pass or fail."
						assist="prompt"
						onChange={(prompt) =>
							onChange((current) => ({ ...current, prompt }))
						}
					/>
				) : (
					<>
						<Field
							id={`${id}-skill`}
							label="Skill"
							hint="Pick a skill of this project or this computer, or type its name without the slash."
							error={node.skill === undefined ? "Write the skill name." : null}
						>
							<SkillCombobox
								id={`${id}-skill`}
								projectId={projectId}
								harness={harnessName}
								harnessLabel={harness.label}
								value={node.skill ?? ""}
								placeholder="wtf.implement-trace"
								invalid={node.skill === undefined}
								describedBy={`${id}-skill-hint`}
								onChange={(value) => {
									const skill = value.replace(/^\//, "").trim();
									onChange((current) =>
										withOptional(current, "skill", skill || undefined),
									);
								}}
							/>
						</Field>
						<TemplateField
							id={`${id}-arguments`}
							label="Arguments (optional)"
							hint={`The agent gets /${node.skill ?? "skill"} followed by this text.`}
							flow={flow}
							nodeId={node.id}
							value={node.prompt}
							className="min-h-16"
							placeholder="{{item.id}}"
							onChange={(prompt) =>
								onChange((current) => ({ ...current, prompt }))
							}
						/>
					</>
				)}
			</InspectorSection>

			<AgentOutcomeSection
				id={`${id}-outcomes`}
				node={node}
				flow={flow}
				onChange={onChange}
				onRenameOutcome={onRenameOutcome}
				onRemoveOutcome={onRemoveOutcome}
				onSetOutcomes={onSetOutcomes}
			/>

			<CascadeSection
				projectId={projectId}
				flow={flow}
				node={node}
				onChange={onChange}
			/>
		</>
	);
}

export function OverrideBadge() {
	return (
		<Badge variant="outline" className="h-4 px-1 text-[0.625rem]">
			This node
		</Badge>
	);
}
