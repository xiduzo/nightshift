import type { ReactNode } from "react";
import { SecretsField } from "../../inspector";
import { ChoiceList, CodeBox, Fact, Segmented, TextLine } from "./blocks";
import { OutputPart } from "./do-parts";
import { OutcomeLines } from "./outcome-lines";
import { Pairs } from "./pairs";
import { editOf, type NodeOf, type PartContext, without } from "./part-context";
import { useSecretNames } from "./secrets";

export function SecretsPart({
	ctx,
	names,
	onChange,
}: {
	ctx: PartContext;
	names: readonly string[];
	onChange: ((names: string[]) => void) | undefined;
}) {
	const { secrets, projectSecrets } = useSecretNames(ctx.projectId);
	return (
		<SecretsField
			id={`${ctx.node.id}-secrets`}
			names={names}
			secrets={secrets}
			projectSecrets={projectSecrets}
			onChange={(next) => onChange?.(next)}
		/>
	);
}

function shellPart(
	key: string,
	ctx: PartContext,
	node: NodeOf<"command">,
): ReactNode {
	const edit = editOf(ctx, "command");
	if (key.startsWith("exit")) return <OutcomeLines ctx={ctx} renamable />;
	switch (key) {
		case "command":
			return (
				<>
					<CodeBox
						label="Shell"
						value={node.command}
						rows={8}
						onChange={
							edit &&
							((command) => edit((current) => ({ ...current, command })))
						}
					/>
					<Fact>Values arrive as environment variables.</Fact>
				</>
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
		case "stdout":
			return (
				<Segmented
					label="What it prints"
					value={node.stdout}
					options={[
						{ value: "text", label: "Text" },
						{ value: "json", label: "JSON" },
					]}
					onChange={(stdout) =>
						edit?.((current) => ({
							...current,
							stdout: stdout as "text" | "json",
						}))
					}
				/>
			);
		case "output":
			return <OutputPart ctx={ctx} node={node} />;
		default:
			return null;
	}
}

function toolPart(
	key: string,
	ctx: PartContext,
	node: NodeOf<"tool">,
): ReactNode {
	const edit = editOf(ctx, "tool");
	switch (key) {
		case "tool":
			return (
				<TextLine
					label="Tool"
					value={node.tool}
					mono
					onChange={
						edit && ((tool) => edit((current) => ({ ...current, tool })))
					}
				/>
			);
		case "connection":
			return (
				<TextLine
					label="Connection"
					value={node.connection}
					onChange={
						edit &&
						((connection) => edit((current) => ({ ...current, connection })))
					}
				/>
			);
		case "arguments":
			return (
				<Pairs
					label="Arguments"
					pairs={node.arguments}
					keyPlaceholder="title"
					valuePlaceholder="{{pick.data.title}}"
					onChange={
						edit &&
						((args) => edit((current) => ({ ...current, arguments: args })))
					}
				/>
			);
		case "output":
			return <OutputPart ctx={ctx} node={node} />;
		default:
			return null;
	}
}

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const WAIT_SECONDS = [10, 30, 60, 120] as const;
const SIZES = [
	256 * 1024,
	1024 * 1024,
	5 * 1024 * 1024,
	10 * 1024 * 1024,
] as const;

function webPart(
	key: string,
	ctx: PartContext,
	node: NodeOf<"web-request">,
): ReactNode {
	const edit = editOf(ctx, "web-request");
	switch (key) {
		case "method":
			return (
				<ChoiceList
					value={node.method}
					choices={METHODS.map((method) => ({ value: method, label: method }))}
					onPick={(method) =>
						edit?.((current) => ({
							...current,
							method: method as (typeof METHODS)[number],
						}))
					}
				/>
			);
		case "url":
			return (
				<>
					<TextLine
						label="Address"
						value={node.url ?? ""}
						placeholder="https://status.example.com/api"
						mono
						onChange={
							edit &&
							((url) =>
								edit((current) => without(current, "url", url || undefined)))
						}
					/>
					<Fact>
						An address with a key goes in a secret. Use ${"{NAME}"} to read it.
					</Fact>
				</>
			);
		case "headers":
			return (
				<Pairs
					label="Headers"
					pairs={node.headers ?? {}}
					keyPlaceholder="Authorization"
					valuePlaceholder="Bearer ${API_TOKEN}"
					onChange={
						edit &&
						((headers) =>
							edit((current) =>
								without(
									current,
									"headers",
									Object.keys(headers).length ? headers : undefined,
								),
							))
					}
				/>
			);
		case "wait":
			return (
				<Segmented
					label="Answer wait"
					value={String(node.timeoutSeconds ?? 30)}
					options={WAIT_SECONDS.map((seconds) => ({
						value: String(seconds),
						label: `${seconds} s`,
					}))}
					onChange={(seconds) =>
						edit?.((current) =>
							without(
								current,
								"timeoutSeconds",
								seconds === "30" ? undefined : Number(seconds),
							),
						)
					}
				/>
			);
		case "size":
			return (
				<Segmented
					label="Size limit"
					value={String(node.maxBytes ?? 1024 * 1024)}
					options={SIZES.map((bytes) => ({
						value: String(bytes),
						label:
							bytes < 1024 * 1024
								? `${bytes / 1024} KB`
								: `${bytes / 1024 / 1024} MB`,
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
		case "output":
			return <OutputPart ctx={ctx} node={node} />;
		default:
			return null;
	}
}

export function commandPart(key: string, ctx: PartContext): ReactNode {
	const { node } = ctx;
	switch (node.type) {
		case "command":
			return shellPart(key, ctx, node);
		case "tool":
			return toolPart(key, ctx, node);
		case "web-request":
			return webPart(key, ctx, node);
		default:
			return null;
	}
}
