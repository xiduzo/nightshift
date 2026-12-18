import type { ReactNode } from "react";
import { ChoiceList, CodeBox, Duration, Fact, TextLine } from "./blocks";
import { OutcomeLines } from "./outcome-lines";
import { editOf, type NodeOf, type PartContext } from "./part-context";

const EVERY = [1, 5, 15, 60] as const;
export const WAITS = [5, 15, 60, 240] as const;

type Until = NodeOf<"wait">["until"];

const UNTIL_KINDS = [
	{ value: "duration", label: "Time passed" },
	{ value: "time", label: "A clock time" },
	{ value: "signal", label: "A signal" },
	{ value: "command", label: "A command" },
	{ value: "url", label: "An address" },
	{ value: "any", label: "A signal or a command" },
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
		case "any":
			return {
				kind: "any",
				signal: { name: "ready" },
				command: { command: "test -f done", everyMinutes: 5 },
			};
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
			<ChoiceList
				value={until.kind}
				choices={UNTIL_KINDS}
				onPick={(kind) => set?.(freshUntil(kind, until))}
			/>
			{until.kind === "any" ? (
				<>
					<TextLine
						label="Signal name"
						value={until.signal.name}
						mono
						onChange={
							set &&
							((name) => set({ ...until, signal: { ...until.signal, name } }))
						}
					/>
					<CodeBox
						label="Or a shell that passes"
						value={until.command.command}
						rows={3}
						onChange={
							set &&
							((command) =>
								set({ ...until, command: { ...until.command, command } }))
						}
					/>
					<Fact>Whichever comes first ends the wait.</Fact>
				</>
			) : null}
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
	if (until.kind === "any")
		return (
			<Duration
				label="Check every"
				value={until.command.everyMinutes}
				presets={EVERY}
				onChange={(everyMinutes) =>
					everyMinutes &&
					edit?.((current) => ({
						...current,
						until: { ...until, command: { ...until.command, everyMinutes } },
					}))
				}
			/>
		);
	if (until.kind !== "command" && until.kind !== "url") return null;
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

export function waitPart(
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
