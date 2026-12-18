import {
	CONVERT_FORMAT_LABEL,
	CONVERT_PAIRS,
	GATE_URGENCIES,
	type GateDeadline,
} from "@nightshift/flows";
import type { ReactNode } from "react";
import {
	Chips,
	ChoiceList,
	CodeBox,
	Duration,
	Fact,
	Segmented,
	TextLine,
	ToggleRow,
} from "./blocks";
import { ProfilePart, ReadsPart } from "./do-parts";
import { OutcomeLines } from "./outcome-lines";
import { editOf, type NodeOf, type PartContext, without } from "./part-context";

const DEADLINES = [60, 240, 480, 1440] as const;
const SIZES = [256 * 1024, 1024 * 1024, 5 * 1024 * 1024] as const;

function sizeLabel(bytes: number): string {
	return bytes < 1024 * 1024
		? `${bytes / 1024} KB`
		: `${bytes / 1024 / 1024} MB`;
}

function DeadlinePart({
	options,
	deadline,
	onChange,
}: {
	options: readonly string[];
	deadline: GateDeadline | undefined;
	onChange: ((deadline: GateDeadline | undefined) => void) | undefined;
}) {
	const choose = deadline?.choose ?? options[0];
	return (
		<>
			<Duration
				label="Deadline"
				value={deadline?.minutes}
				presets={DEADLINES}
				none="No deadline"
				onChange={(minutes) =>
					onChange?.(
						minutes === undefined || choose === undefined
							? undefined
							: { minutes, choose },
					)
				}
			/>
			{deadline?.at ? (
				<Fact>Now set to a clock time: {deadline.at}.</Fact>
			) : null}
			<Fact>
				When nobody answers in time, the run takes the option you pick next.
			</Fact>
		</>
	);
}

function ThenPart({
	options,
	deadline,
	onChange,
}: {
	options: readonly string[];
	deadline: GateDeadline | undefined;
	onChange: ((deadline: GateDeadline) => void) | undefined;
}) {
	if (!deadline) return <Fact>Set a deadline first.</Fact>;
	return (
		<ChoiceList
			value={deadline.choose}
			choices={options.map((name) => ({ value: name, label: name }))}
			onPick={(choose) => onChange?.({ ...deadline, choose })}
		/>
	);
}

function decisionPart(
	key: string,
	ctx: PartContext,
	node: NodeOf<"decision">,
): ReactNode {
	const edit = editOf(ctx, "decision");
	const names = node.options.map((option) => option.name);
	switch (key) {
		case "options":
			return <OutcomeLines ctx={ctx} renamable />;
		case "rule": {
			const [first] = node.options;
			if (!first) return <Fact>Add an option first.</Fact>;
			return (
				<>
					<CodeBox
						label={`${first.name} when · JSONata`}
						value={first.when ?? ""}
						rows={4}
						placeholder="data.count > 10"
						onChange={
							edit &&
							((when) =>
								edit((current) => ({
									...current,
									options: current.options.map((option, index) =>
										index === 0
											? without(option, "when", when || undefined)
											: option,
									),
								})))
						}
					/>
					<Fact>The first option whose rule holds wins.</Fact>
				</>
			);
		}
		case "fallback":
			return (
				<>
					<ChoiceList
						value={
							node.options.find((option, index) => index > 0 && !option.when)
								?.name
						}
						choices={names
							.slice(1)
							.map((name) => ({ value: name, label: name }))}
						onPick={(name) =>
							edit?.((current) => ({
								...current,
								options: current.options.map((option) =>
									option.name === name
										? without(option, "when", undefined)
										: option,
								),
							}))
						}
					/>
					<Fact>The run takes this option when no rule holds.</Fact>
				</>
			);
		case "decider":
			return (
				<ProfilePart
					ctx={ctx}
					kind="model"
					value={node.profile}
					onPick={
						edit && ((profile) => edit((current) => ({ ...current, profile })))
					}
				/>
			);
		case "prompt":
			return node.by === "person" ? (
				<>
					<TextLine
						label="Title"
						value={node.title ?? ""}
						placeholder="Publish this week's digest?"
						onChange={
							edit &&
							((title) =>
								edit((current) =>
									without(current, "title", title || undefined),
								))
						}
					/>
					<CodeBox
						label="Question · Markdown"
						value={node.prompt}
						onChange={
							edit && ((prompt) => edit((current) => ({ ...current, prompt })))
						}
					/>
				</>
			) : (
				<CodeBox
					label="Question · Markdown"
					value={node.prompt}
					onChange={
						edit && ((prompt) => edit((current) => ({ ...current, prompt })))
					}
				/>
			);
		case "who":
			return (
				<Fact>
					A person of this Space answers in the Inbox or on the phone.
				</Fact>
			);
		case "urgency":
			return (
				<>
					<Segmented
						label="Urgency"
						value={node.urgency ?? "today"}
						options={GATE_URGENCIES.map((value) => ({ value, label: value }))}
						onChange={(urgency) =>
							edit?.((current) =>
								without(
									current,
									"urgency",
									urgency === "today"
										? undefined
										: (urgency as NodeOf<"decision">["urgency"]),
								),
							)
						}
					/>
					<Fact>Only now sends a push to the phone.</Fact>
				</>
			);
		case "brief":
			return (
				<>
					{(["situation", "background"] as const).map((field) => (
						<CodeBox
							key={field}
							label={field}
							value={node[field] ?? ""}
							rows={3}
							onChange={
								edit &&
								((text) =>
									edit((current) => without(current, field, text || undefined)))
							}
						/>
					))}
					<span className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
						Advice
					</span>
					<ChoiceList
						value={node.recommend?.option}
						choices={names.map((name) => ({ value: name, label: name }))}
						onPick={(option) =>
							edit?.((current) =>
								without(
									current,
									"recommend",
									current.recommend?.option === option
										? undefined
										: { ...current.recommend, option },
								),
							)
						}
					/>
					<Fact>Pick the option you advise. Pick it again to clear it.</Fact>
				</>
			);
		case "deadline":
			return (
				<DeadlinePart
					options={names}
					deadline={node.deadline}
					onChange={
						edit &&
						((deadline) =>
							edit((current) => without(current, "deadline", deadline)))
					}
				/>
			);
		case "then":
			return (
				<ThenPart
					options={names}
					deadline={node.deadline}
					onChange={
						edit &&
						((deadline) => edit((current) => ({ ...current, deadline })))
					}
				/>
			);
		case "lock":
			return (
				<ToggleRow
					label="Answer from the lock screen"
					detail="The phone shows the options without opening Night Shift."
					checked={node.lockScreen === true}
					onChange={
						edit &&
						((on) =>
							edit((current) =>
								without(current, "lockScreen", on || undefined),
							))
					}
				/>
			);
		case "reads":
			return <ReadsPart ctx={ctx} />;
		default:
			return null;
	}
}

function valuePart(
	key: string,
	ctx: PartContext,
	node: NodeOf<"value">,
): ReactNode {
	const edit = editOf(ctx, "value");
	switch (key) {
		case "decider":
			return (
				<ProfilePart
					ctx={ctx}
					kind="model"
					value={node.profile}
					onPick={
						edit && ((profile) => edit((current) => ({ ...current, profile })))
					}
				/>
			);
		case "prompt":
			return (
				<CodeBox
					label="Instructions · Markdown"
					value={node.prompt ?? ""}
					onChange={
						edit &&
						((prompt) =>
							edit((current) =>
								without(current, "prompt", prompt || undefined),
							))
					}
				/>
			);
		case "expression":
			return (
				<>
					<CodeBox
						label="Rule · JSONata"
						value={node.expression ?? ""}
						rows={4}
						placeholder="items[status = 'open']"
						onChange={
							edit &&
							((expression) =>
								edit((current) =>
									without(current, "expression", expression || undefined),
								))
						}
					/>
					<Fact>Leave it empty to keep everything.</Fact>
				</>
			);
		case "who":
			return <Fact>A person of this Space fills it in from the Inbox.</Fact>;
		case "default":
			return (
				<>
					<CodeBox
						label="Default value · JSON"
						value={
							node.default === undefined
								? ""
								: JSON.stringify(node.default, null, 2)
						}
						rows={4}
						placeholder='"skip"'
						onChange={
							edit &&
							((text) => {
								if (text.trim() === "") {
									edit((current) => without(current, "default", undefined));
									return;
								}
								try {
									const value = JSON.parse(text) as NodeOf<"value">["default"];
									edit((current) => ({ ...current, default: value }));
								} catch {}
							})
						}
					/>
					<Fact>The run takes this value when nobody answers in time.</Fact>
				</>
			);
		case "deadline":
			return (
				<Duration
					label="Deadline"
					value={node.deadline?.minutes}
					presets={DEADLINES}
					none="No deadline"
					onChange={(minutes) =>
						edit?.((current) =>
							without(
								current,
								"deadline",
								minutes === undefined
									? undefined
									: { ...current.deadline, minutes },
							),
						)
					}
				/>
			);
		case "reads":
			return <ReadsPart ctx={ctx} />;
		default:
			return null;
	}
}

function convertPart(
	key: string,
	ctx: PartContext,
	node: NodeOf<"convert">,
): ReactNode {
	const edit = editOf(ctx, "convert");
	switch (key) {
		case "value":
			return (
				<CodeBox
					label="Text it reads"
					value={node.value}
					rows={3}
					onChange={
						edit && ((value) => edit((current) => ({ ...current, value })))
					}
				/>
			);
		case "from":
		case "to": {
			const pairs = CONVERT_PAIRS.filter((pair) =>
				key === "from" ? pair.to === node.to : pair.from === node.from,
			);
			return (
				<>
					<ChoiceList
						value={node[key]}
						choices={pairs.map((pair) => ({
							value: pair[key],
							label: CONVERT_FORMAT_LABEL[pair[key]],
						}))}
						onPick={(format) =>
							edit?.((current) => ({
								...current,
								[key]: format as NodeOf<"convert">["from"],
							}))
						}
					/>
					<Fact>Only the pairs Night Shift can turn show here.</Fact>
				</>
			);
		}
		case "size":
			return (
				<Segmented
					label="Size limit"
					value={String(node.maxBytes ?? 1024 * 1024)}
					options={SIZES.map((bytes) => ({
						value: String(bytes),
						label: sizeLabel(bytes),
					}))}
					onChange={(bytes) =>
						edit?.((current) =>
							without(
								current,
								"maxBytes",
								bytes === String(1024 * 1024) ? undefined : Number(bytes),
							),
						)
					}
				/>
			);
		default:
			return null;
	}
}

function sincePart(
	key: string,
	ctx: PartContext,
	node: NodeOf<"since-last-run">,
): ReactNode {
	const edit = editOf(ctx, "since-last-run");
	switch (key) {
		case "items":
			return (
				<CodeBox
					label="List it watches"
					value={node.items ?? node.value ?? ""}
					rows={3}
					placeholder="{{fetch.data.items}}"
					onChange={
						edit &&
						((items) =>
							edit((current) => without(current, "items", items || undefined)))
					}
				/>
			);
		case "key":
			return (
				<>
					<TextLine
						label="Key"
						value={node.key ?? ""}
						placeholder="id"
						mono
						onChange={
							edit &&
							((name) =>
								edit((current) => without(current, "key", name || undefined)))
						}
					/>
					<Fact>
						The field that names an item. Leave it empty to compare whole items.
					</Fact>
				</>
			);
		case "outcomes":
			return <OutcomeLines ctx={ctx} />;
		case "compare":
			return (
				<Chips
					label="Fields to compare"
					values={node.compare ?? []}
					placeholder="title"
					onChange={
						edit &&
						((compare) =>
							edit((current) =>
								without(
									current,
									"compare",
									compare.length ? compare : undefined,
								),
							))
					}
				/>
			);
		case "first":
			return (
				<Segmented
					label="First run"
					value={node.firstRun ?? "new"}
					options={[
						{ value: "new", label: "Everything is new" },
						{ value: "same", label: "Nothing is new" },
					]}
					onChange={(first) =>
						edit?.((current) =>
							without(
								current,
								"firstRun",
								first === "new" ? undefined : "same",
							),
						)
					}
				/>
			);
		case "scope":
			return (
				<>
					<TextLine
						label="Remember per"
						value={node.scope ?? ""}
						placeholder="{{inputs.feed}}"
						mono
						onChange={
							edit &&
							((scope) =>
								edit((current) =>
									without(current, "scope", scope || undefined),
								))
						}
					/>
					<Fact>Each value keeps its own memory.</Fact>
				</>
			);
		default:
			return null;
	}
}

export function decidePart(key: string, ctx: PartContext): ReactNode {
	const { node } = ctx;
	switch (node.type) {
		case "decision":
			return decisionPart(key, ctx, node);
		case "value":
			return valuePart(key, ctx, node);
		case "convert":
			return convertPart(key, ctx, node);
		case "since-last-run":
			return sincePart(key, ctx, node);
		default:
			return null;
	}
}
