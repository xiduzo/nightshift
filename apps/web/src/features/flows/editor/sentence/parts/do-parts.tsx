import {
	dataLinks,
	nodeOutcomes,
	setAgentOutcomes,
	withOutputSchema,
} from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { connectionQueries } from "@/features/agents";
import { formatCost, formatSpan } from "@/shared/format";
import { GradeTile } from "../../../assistant";
import { median } from "../../../routes";
import {
	OutputSchemaField,
	ToolsField,
	useCommandTools,
} from "../../inspector";
import { nameOf } from "../sentence-model";
import { ChoiceList, Fact, RadioCards, TextLine } from "./blocks";
import { useProfileEnergy } from "./energy";
import { OutcomeLines } from "./outcome-lines";
import { editOf, type NodeOf, type PartContext, without } from "./part-context";
import { refKey, useProfileOptions } from "./profiles";

export function visitsFact(ctx: PartContext): string | null {
	const { facts } = ctx;
	if (!facts || facts.visits === 0) return null;
	const usual = median(facts.ms);
	return [
		`${facts.visits} ${facts.visits === 1 ? "visit" : "visits"} in ${facts.runs} ${facts.runs === 1 ? "run" : "runs"}`,
		facts.costUsd > 0
			? `${formatCost(facts.costUsd / facts.visits)} a visit`
			: null,
		usual === null ? null : `usually ${formatSpan(usual)}`,
	]
		.filter(Boolean)
		.join(" · ");
}

export function ProfilePart({
	ctx,
	kind,
	value,
	onPick,
}: {
	ctx: PartContext;
	kind: "agent" | "model";
	value: NodeOf<"agent">["profile"];
	onPick: ((ref: NonNullable<NodeOf<"agent">["profile"]>) => void) | undefined;
}) {
	const options = useProfileOptions(ctx.projectId, kind);
	const energyOf = useProfileEnergy(ctx.projectId);
	const fact = visitsFact(ctx);
	return (
		<>
			<ChoiceList
				search="Find a profile…"
				value={refKey(value)}
				choices={options.map((option) => {
					const { energy, model } = energyOf(option.ref);
					return {
						value: refKey(option.ref),
						label: option.name,
						detail: [option.device, model].filter(Boolean).join(" · "),
						mark: energy ? (
							<GradeTile grade={energy.grade} />
						) : (
							<span className="block size-4" />
						),
					};
				})}
				onPick={(key) => {
					const option = options.find((each) => refKey(each.ref) === key);
					if (option && onPick) onPick(option.ref);
				}}
			/>
			{fact ? <Fact>{fact}</Fact> : null}
		</>
	);
}

function WherePart({ ctx, node }: { ctx: PartContext; node: NodeOf<"agent"> }) {
	const options = useProfileOptions(ctx.projectId, "agent");
	const name = node.profile ? ctx.profileName(node.profile)?.name : undefined;
	const same = options.filter((option) => option.name === name);
	const edit = editOf(ctx, "agent");
	if (!node.profile)
		return <Fact>Pick a profile first. A profile names its computer.</Fact>;
	return (
		<>
			<ChoiceList
				value={refKey(node.profile)}
				choices={same.map((option) => ({
					value: refKey(option.ref),
					label: option.device,
					detail: option.thisDevice ? "You work here" : undefined,
				}))}
				onPick={(key) => {
					const option = same.find((each) => refKey(each.ref) === key);
					if (option)
						edit?.((current) => ({ ...current, profile: option.ref }));
				}}
			/>
			<Fact>Each computer that has {name} shows here.</Fact>
		</>
	);
}

export function ReadsPart({ ctx }: { ctx: PartContext }) {
	const links = dataLinks(ctx.flow).filter((link) => link.to === ctx.node.id);
	if (links.length === 0)
		return (
			<Fact>
				It reads no data of earlier steps. Type {"{{"} in its task to add some.
			</Fact>
		);
	return (
		<div className="flex flex-col gap-2">
			{links.map((link) => {
				const source = ctx.flow.nodes.find((node) => node.id === link.from);
				return (
					<div key={link.from} className="flex flex-col gap-1">
						<span className="text-xs">
							{source ? nameOf(source) : link.from}
						</span>
						<div className="flex flex-wrap gap-1">
							{(link.refs.length ? link.refs : [""]).map((ref) => (
								<code
									key={ref}
									className="rounded-sm bg-outcome-sky/10 px-1 font-mono text-xs text-outcome-sky"
								>
									{`{{${link.from}${ref ? `.${ref}` : ""}}}`}
								</code>
							))}
						</div>
					</div>
				);
			})}
			<Fact>It reads only what its task names.</Fact>
		</div>
	);
}

const PERMISSIONS = [
	{
		value: "profile",
		label: "As its profile says",
		detail: "The profile decides.",
	},
	{
		value: "default",
		label: "Ask before each edit",
		detail: "The run waits for you at every file change.",
	},
	{
		value: "acceptEdits",
		label: "Edit files on its own",
		detail: "It changes files in its own copy of the project.",
	},
	{
		value: "auto",
		label: "Work on its own",
		detail: "It edits and runs commands without asking.",
	},
	{ value: "plan", label: "Only read", detail: "It cannot change files." },
] as const;

function ToolsPart({ ctx, node }: { ctx: PartContext; node: NodeOf<"agent"> }) {
	const { forCommands } = useCommandTools();
	const daemon = useQuery({
		...connectionQueries.list(),
		meta: { quietErrors: true },
	});
	const edit = editOf(ctx, "agent");
	return (
		<ToolsField
			id={`${node.id}-tools`}
			clis={node.clis ?? []}
			connections={node.connections ?? []}
			cliTools={forCommands}
			daemonConnections={daemon.data?.connections}
			onChange={(next) =>
				edit?.((current) =>
					without(
						without(current, "clis", next.clis.length ? next.clis : undefined),
						"connections",
						next.connections.length ? next.connections : undefined,
					),
				)
			}
		/>
	);
}

function OutputPart({
	ctx,
	node,
	fieldsOnly = false,
}: {
	ctx: PartContext;
	node: NodeOf<
		"agent" | "command" | "tool" | "web-request" | "value" | "convert"
	>;
	fieldsOnly?: boolean;
}) {
	const { edit } = ctx;
	return (
		<OutputSchemaField
			id={`${node.id}-output`}
			nodeId={node.id}
			output={node.output}
			rootObject
			inferred={node.outputInferred === true}
			fieldsOnly={fieldsOnly}
			onConfirm={() =>
				edit?.node((current) =>
					withOutputSchema(
						current,
						"output" in current ? current.output : undefined,
					),
				)
			}
			onChange={(output) =>
				edit?.node((current) => withOutputSchema(current, output))
			}
		/>
	);
}

function OfflinePart({
	ctx,
	node,
}: {
	ctx: PartContext;
	node: NodeOf<"agent">;
}) {
	const options = useProfileOptions(ctx.projectId, "agent").filter(
		(option) => option.ref.device !== node.profile?.device,
	);
	const edit = editOf(ctx, "agent");
	const chosen = node.fallbacks?.[0];
	return (
		<RadioCards
			label="When the computer is off"
			value={chosen ? refKey(chosen) : "wait"}
			cards={[
				{
					value: "wait",
					label: "Waits",
					detail: "The run waits until this computer is back.",
					badge: "Default",
				},
				...options.map((option) => ({
					value: refKey(option.ref),
					label: `Uses ${option.name} on ${option.device}`,
					detail: "Personal secrets stay on their computer.",
				})),
			]}
			onChange={(key) => {
				const option = options.find((each) => refKey(each.ref) === key);
				edit?.((current) =>
					without(current, "fallbacks", option ? [option.ref] : undefined),
				);
			}}
		/>
	);
}

function agentPart(
	key: string,
	ctx: PartContext,
	node: NodeOf<"agent">,
): ReactNode {
	const edit = editOf(ctx, "agent");
	switch (key) {
		case "profile":
			return (
				<ProfilePart
					ctx={ctx}
					kind="agent"
					value={node.profile}
					onPick={
						edit && ((ref) => edit((current) => ({ ...current, profile: ref })))
					}
				/>
			);
		case "where":
			return <WherePart ctx={ctx} node={node} />;
		case "outcomes":
			return (
				<OutcomeLines
					ctx={ctx}
					renamable
					onAdd={() =>
						ctx.edit?.flow((flow) => {
							const current =
								node.outcomes ?? nodeOutcomes(node).map((name) => ({ name }));
							let name = "outcome";
							for (let n = 2; current.some((each) => each.name === name); n++)
								name = `outcome-${n}`;
							return setAgentOutcomes(flow, node.id, [...current, { name }])
								.flow;
						})
					}
				/>
			);
		case "reads":
			return <ReadsPart ctx={ctx} />;
		case "permission":
			return (
				<RadioCards
					label="Permission"
					value={node.permissionMode ?? "profile"}
					cards={PERMISSIONS}
					onChange={(mode) =>
						edit?.((current) =>
							without(
								current,
								"permissionMode",
								mode === "profile"
									? undefined
									: (mode as NonNullable<NodeOf<"agent">["permissionMode"]>),
							),
						)
					}
				/>
			);
		case "tools":
			return <ToolsPart ctx={ctx} node={node} />;
		case "output":
			return <OutputPart ctx={ctx} node={node} />;
		case "skill":
			return (
				<>
					<TextLine
						label="Skill"
						value={node.skill ?? ""}
						placeholder="renovate-triage"
						mono
						onChange={
							edit &&
							((skill) =>
								edit((current) =>
									without(
										current,
										"skill",
										skill.replace(/^\//, "").trim() || undefined,
									),
								))
						}
					/>
					<Fact>
						A skill of this project or this computer. Leave it empty to work
						from the task.
					</Fact>
				</>
			);
		case "offline":
			return <OfflinePart ctx={ctx} node={node} />;
		default:
			return null;
	}
}

export function doPart(key: string, ctx: PartContext): ReactNode {
	return ctx.node.type === "agent" ? agentPart(key, ctx, ctx.node) : null;
}

export { OutputPart };
