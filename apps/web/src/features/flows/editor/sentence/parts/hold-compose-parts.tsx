import type { EndStatus } from "@nightshift/flows";
import type { ReactNode } from "react";
import { END_STATUS_LABEL } from "../../../canvas";
import {
	CodeBox,
	Duration,
	Fact,
	RadioCards,
	Segmented,
	TextLine,
} from "./blocks";
import { SecretsPart } from "./command-parts";
import { OutcomeLines } from "./outcome-lines";
import { Pairs } from "./pairs";
import { editOf, type NodeOf, type PartContext, without } from "./part-context";

const EVERY = [1, 5, 15, 60] as const;
const WAITS = [5, 15, 60, 240] as const;

type Until = NodeOf<"wait">["until"];

const UNTIL_KINDS = [
	{ value: "duration", label: "Time passed" },
	{ value: "time", label: "A clock time" },
	{ value: "signal", label: "A signal" },
	{ value: "command", label: "A command" },
	{ value: "url", label: "An address" },
] as const;

function freshUntil(kind: string, until: Until): Until {
	if (kind === until.kind) return until;
	switch (kind) {
		case "time":
			return { kind: "time", at: "07:00" };
		case "signal":
			return { kind: "signal", name: "ready" };
		case "command":
			return { kind: "command", command: "test -f done", everyMinutes: 5 };
		case "url":
			return { kind: "url", url: "https://", everyMinutes: 5 };
		default:
			return { kind: "duration", minutes: 60 };
	}
}

function UntilPart({ ctx, node }: { ctx: PartContext; node: NodeOf<"wait"> }) {
	const edit = editOf(ctx, "wait");
	const until = node.until;
	const set =
		edit && ((next: Until) => edit((current) => ({ ...current, until: next })));
	return (
		<>
			{until.kind === "any" ? (
				<Fact>
					It waits for a signal or a command. Change it in All settings.
				</Fact>
			) : (
				<Segmented
					label="What it waits for"
					value={until.kind}
					options={UNTIL_KINDS}
					onChange={(kind) => set?.(freshUntil(kind, until))}
				/>
			)}
			{until.kind === "duration" ? (
				<Duration
					label="Wait"
					value={until.minutes}
					presets={WAITS}
					onChange={(minutes) => minutes && set?.({ ...until, minutes })}
				/>
			) : null}
			{until.kind === "time" ? (
				<TextLine
					label="Clock time"
					value={until.at}
					placeholder="07:00"
					mono
					onChange={set && ((at) => set({ ...until, at }))}
				/>
			) : null}
			{until.kind === "signal" ? (
				<>
					<TextLine
						label="Signal name"
						value={until.name}
						mono
						onChange={set && ((name) => set({ ...until, name }))}
					/>
					<Fact>
						A person sends it from the run page, or a webhook of this project.
					</Fact>
				</>
			) : null}
			{until.kind === "command" ? (
				<CodeBox
					label="Shell"
					value={until.command}
					rows={3}
					onChange={set && ((command) => set({ ...until, command }))}
				/>
			) : null}
			{until.kind === "url" ? (
				<TextLine
					label="Address"
					value={until.url}
					mono
					onChange={set && ((url) => set({ ...until, url }))}
				/>
			) : null}
		</>
	);
}

function everyPart(ctx: PartContext, node: NodeOf<"wait">): ReactNode {
	const edit = editOf(ctx, "wait");
	const until = node.until;
	if (until.kind !== "command" && until.kind !== "url")
		return <Fact>Change it in All settings.</Fact>;
	return (
		<Duration
			label="Check every"
			value={until.everyMinutes}
			presets={EVERY}
			onChange={(everyMinutes) =>
				everyMinutes &&
				edit?.((current) => ({ ...current, until: { ...until, everyMinutes } }))
			}
		/>
	);
}

const SCOPES = [
	{
		value: "run",
		label: "The whole run",
		detail: "It lets go when the run ends.",
	},
	{
		value: "section",
		label: "Its Section",
		detail: "It lets go when the run leaves the Section.",
	},
] as const;

function scopeCards(
	ctx: PartContext,
	scope: NodeOf<"lease">["scope"],
	set: ((scope: NodeOf<"lease">["scope"]) => void) | undefined,
): ReactNode {
	const section = ctx.flow.sections?.find((each) =>
		each.nodes.includes(ctx.node.id),
	);
	const cards = section ? SCOPES : SCOPES.slice(0, 1);
	return (
		<RadioCards
			label="Held until"
			value={scope === undefined || scope === "run" ? "run" : "section"}
			cards={cards}
			onChange={(value) =>
				set?.(
					value === "section" && section ? { section: section.id } : undefined,
				)
			}
		/>
	);
}

function waitPart(
	key: string,
	ctx: PartContext,
	node: NodeOf<"wait">,
): ReactNode {
	switch (key) {
		case "until":
			return <UntilPart ctx={ctx} node={node} />;
		case "every":
			return everyPart(ctx, node);
		case "outcomes":
		case "timeout-goes":
			return (
				<OutcomeLines
					ctx={ctx}
					outcomes={key === "timeout-goes" ? ["timeout"] : undefined}
				/>
			);
		default:
			return null;
	}
}

function leasePart(
	key: string,
	ctx: PartContext,
	node: NodeOf<"lease">,
): ReactNode {
	const edit = editOf(ctx, "lease");
	switch (key) {
		case "name":
			return (
				<>
					<TextLine
						label="Lease name"
						value={node.name}
						mono
						onChange={
							edit && ((name) => edit((current) => ({ ...current, name })))
						}
					/>
					<Fact>Runs that hold the same name take turns.</Fact>
				</>
			);
		case "scope":
			return scopeCards(
				ctx,
				node.scope,
				edit &&
					((scope) => edit((current) => without(current, "scope", scope))),
			);
		case "wait":
			return (
				<Duration
					label="Wait for a turn"
					value={node.waitMinutes || undefined}
					presets={WAITS}
					none="No wait"
					onChange={(waitMinutes) =>
						edit?.((current) => without(current, "waitMinutes", waitMinutes))
					}
				/>
			);
		case "busy":
			return <OutcomeLines ctx={ctx} outcomes={["busy"]} />;
		default:
			return null;
	}
}

function servicePart(
	key: string,
	ctx: PartContext,
	node: NodeOf<"service">,
): ReactNode {
	const edit = editOf(ctx, "service");
	const ready = node.ready;
	const setReady =
		edit &&
		((next: typeof ready) => edit((current) => ({ ...current, ready: next })));
	switch (key) {
		case "start":
			return (
				<CodeBox
					label="Shell"
					value={node.start}
					rows={6}
					onChange={
						edit && ((start) => edit((current) => ({ ...current, start })))
					}
				/>
			);
		case "ready":
			return (
				<>
					<TextLine
						label="Address that answers"
						value={ready.url ?? ""}
						placeholder="http://localhost:8080/health"
						mono
						onChange={
							setReady &&
							((url) => setReady(without(ready, "url", url || undefined)))
						}
					/>
					<TextLine
						label="Or a command that passes"
						value={ready.command ?? ""}
						placeholder="pg_isready"
						mono
						onChange={
							setReady &&
							((command) =>
								setReady(without(ready, "command", command || undefined)))
						}
					/>
				</>
			);
		case "ready-limit":
			return (
				<Duration
					label="Start limit"
					value={ready.timeoutMinutes ?? 5}
					presets={[1, 5, 15] as const}
					onChange={(minutes) =>
						setReady?.(
							without(
								ready,
								"timeoutMinutes",
								minutes === 5 ? undefined : minutes,
							),
						)
					}
				/>
			);
		case "scope":
			return scopeCards(
				ctx,
				node.scope,
				edit &&
					((scope) => edit((current) => without(current, "scope", scope))),
			);
		case "secrets":
			return (
				<SecretsPart
					ctx={ctx}
					names={node.secrets ?? []}
					onChange={
						edit &&
						((names) =>
							edit((current) =>
								without(current, "secrets", names.length ? names : undefined),
							))
					}
				/>
			);
		default:
			return null;
	}
}

function callPart(
	key: string,
	ctx: PartContext,
	node: NodeOf<"call">,
): ReactNode {
	const edit = editOf(ctx, "call");
	const each = node.each;
	switch (key) {
		case "flow":
			return (
				<>
					<TextLine
						label="Flow or kit"
						value={node.flow}
						mono
						onChange={
							edit && ((flow) => edit((current) => ({ ...current, flow })))
						}
					/>
					<Fact>
						A flow of this project, or a kit such as
						kit:github/publish-draft-pr.
					</Fact>
				</>
			);
		case "inputs":
			return (
				<Pairs
					label="Inputs"
					pairs={node.inputs}
					keyPlaceholder="topic"
					valuePlaceholder="{{pick.data.topic}}"
					onChange={
						edit && ((inputs) => edit((current) => ({ ...current, inputs })))
					}
				/>
			);
		case "each":
			if (!each) return null;
			return each.source.kind === "json" ? (
				<CodeBox
					label="List · JSON or template"
					value={each.source.value}
					rows={3}
					onChange={
						edit &&
						((value) =>
							edit((current) => ({
								...current,
								each: { ...each, source: { kind: "json", value } },
							})))
					}
				/>
			) : (
				<CodeBox
					label="Shell that prints a JSON list"
					value={each.source.command}
					rows={3}
					onChange={
						edit &&
						((command) =>
							edit((current) => ({
								...current,
								each: { ...each, source: { kind: "command", command } },
							})))
					}
				/>
			);
		case "branch":
			if (!each) return null;
			return (
				<RadioCards
					label="Branches"
					value={each.branch}
					cards={[
						{
							value: "per-item",
							label: "One per item",
							detail: "Each item builds on the one before.",
						},
						{
							value: "shared",
							label: "One shared",
							detail: "All items work on the same branch.",
						},
					]}
					onChange={(branch) =>
						edit?.((current) => ({
							...current,
							each: { ...each, branch: branch as typeof each.branch },
						}))
					}
				/>
			);
		default:
			return null;
	}
}

function endPart(
	key: string,
	ctx: PartContext,
	node: NodeOf<"end">,
): ReactNode {
	const edit = editOf(ctx, "end");
	const report = node.report;
	switch (key) {
		case "status":
			return (
				<RadioCards
					label="Result"
					value={node.status}
					cards={(Object.keys(END_STATUS_LABEL) as EndStatus[]).map(
						(status) => ({
							value: status,
							label: END_STATUS_LABEL[status],
							detail:
								status === "failed"
									? "The run fails on purpose."
									: status === "nothing-to-do"
										? "The run found no work. It is not a failure."
										: "The run did its work.",
						}),
					)}
					onChange={(status) =>
						edit?.((current) => ({ ...current, status: status as EndStatus }))
					}
				/>
			);
		case "message":
			return (
				<>
					<TextLine
						label="Message"
						value={node.message ?? ""}
						placeholder="3 new papers on {{inputs.topic}}"
						onChange={
							edit &&
							((message) =>
								edit((current) =>
									without(current, "message", message || undefined),
								))
						}
					/>
					<Fact>
						One line for a person. The runs list and the notification show it.
					</Fact>
				</>
			);
		case "report":
			return (
				<>
					<Segmented
						label="Report"
						value={report?.kind ?? "none"}
						options={[
							{ value: "none", label: "None" },
							{ value: "text", label: "Written here" },
							{ value: "file", label: "From a file" },
						]}
						onChange={(kind) =>
							edit?.((current) =>
								without(
									current,
									"report",
									kind === "text"
										? { kind: "text", text: "" }
										: kind === "file"
											? { kind: "file", path: "report.md" }
											: undefined,
								),
							)
						}
					/>
					{report?.kind === "text" ? (
						<CodeBox
							label="Report · Markdown"
							value={report.text}
							onChange={
								edit &&
								((text) =>
									edit((current) => ({
										...current,
										report: { kind: "text", text },
									})))
							}
						/>
					) : null}
					{report?.kind === "file" ? (
						<TextLine
							label="File"
							value={report.path}
							mono
							onChange={
								edit &&
								((path) =>
									edit((current) => ({
										...current,
										report: { kind: "file", path },
									})))
							}
						/>
					) : null}
				</>
			);
		default:
			return null;
	}
}

export function holdComposePart(key: string, ctx: PartContext): ReactNode {
	const { node } = ctx;
	switch (node.type) {
		case "wait":
			return waitPart(key, ctx, node);
		case "lease":
			return leasePart(key, ctx, node);
		case "service":
			return servicePart(key, ctx, node);
		case "call":
			return callPart(key, ctx, node);
		case "join":
			return key === "wait" ? (
				<Segmented
					label="Wait for"
					value={node.wait}
					options={[
						{ value: "all", label: "All branches" },
						{ value: "first", label: "The first" },
					]}
					onChange={(wait) =>
						editOf(
							ctx,
							"join",
						)?.((current) => ({
							...current,
							wait: wait as typeof current.wait,
						}))
					}
				/>
			) : null;
		case "end":
			return endPart(key, ctx, node);
		default:
			return null;
	}
}
