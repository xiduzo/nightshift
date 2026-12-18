import {
	type FlowNode,
	nodeOutcomes,
	type ProfileRef,
} from "@nightshift/flows";
import {
	firstLine,
	joined,
	listed,
	outputPart,
	part,
	profileNames,
	profileText,
	readsPart,
	type Sentence,
	type SentenceContext,
	setOr,
	short,
	timeLimit,
	type Word,
} from "./sentence-model";

type NodeOf<T extends FlowNode["type"]> = Extract<FlowNode, { type: T }>;

const PERMISSION: Record<string, string> = {
	default: "ask before each edit",
	acceptEdits: "edit files on its own",
	auto: "work on its own",
	bypassPermissions: "do anything",
	plan: "only read",
};

type Tier = { label?: string; profile?: ProfileRef; person?: unknown };

export function cascadeText(
	cascade: readonly Tier[] | undefined,
	ctx: SentenceContext,
): string {
	if (!cascade || cascade.length < 2) return "no cascade";
	return `to ${listed(
		cascade.slice(1).map((tier) => {
			if ("person" in tier && tier.person) return "you";
			if (tier.label) return tier.label;
			return tier.profile
				? (ctx.profileName(tier.profile)?.name ?? "a profile")
				: "the next tier";
		}),
	)}`;
}

export function agentSentence(
	node: NodeOf<"agent">,
	ctx: SentenceContext,
): Sentence {
	const { who, where } = profileText(node.profile, ctx, "the default agent");
	const tools = [...(node.clis ?? []), ...(node.connections ?? [])];
	const fallbacks = node.fallbacks ?? [];
	return [
		[
			part("profile", "Agent", who, setOr(node.profile)),
			"on",
			part("where", "Where it runs", where, setOr(node.profile)),
			"does",
			part("prompt", "Task", short(node.prompt), "you"),
			"and answers with",
			part(
				"outcomes",
				"Outcomes and their lines",
				joined(nodeOutcomes(node)),
				setOr(node.outcomes),
			),
		],
		[
			"It reads",
			readsPart(node, ctx),
			"and may",
			part(
				"permission",
				"Permission",
				node.permissionMode
					? (PERMISSION[node.permissionMode] ?? node.permissionMode)
					: "work as its profile says",
				setOr(node.permissionMode),
			),
			"with",
			part(
				"tools",
				"Tools and connections",
				listed(tools, "no tools"),
				tools.length ? "you" : "default",
			),
			". It gives back",
			outputPart(node),
			"and uses",
			part("skill", "Skill", node.skill ?? "no skill", setOr(node.skill)),
		],
		[
			"It stops after",
			timeLimit(node, ctx),
			"and climbs",
			part(
				"cascade",
				"Cascade tiers",
				cascadeText(node.cascade, ctx),
				setOr(node.cascade),
			),
			". When its computer is off it",
			part(
				"offline",
				"When the computer is off",
				fallbacks.length === 0
					? "waits"
					: `uses ${listed(profileNames(fallbacks, ctx))}`,
				fallbacks.length === 0 ? "default" : "you",
			),
		],
	];
}

export function commandSentence(
	node: NodeOf<"command">,
	ctx: SentenceContext,
): Sentence {
	const exits = node.exits ?? [];
	const data = exits.filter((exit) => exit.code === "data");
	const coded = exits.filter((exit) => typeof exit.code === "number");
	const other = exits.find((exit) => exit.code === undefined);
	const secrets = node.secrets ?? [];
	const answers: Word[] =
		exits.length === 0
			? [
					"Exit 0 is",
					part("exits", "Exit codes", "pass", "default"),
					", other codes are",
					part("exits-other", "Other exit codes", "fail", "default"),
				]
			: [
					...(data.length
						? [
								"Its output picks",
								part(
									"exits-data",
									"Outcomes from its output",
									joined(data.map((exit) => exit.name)),
									"you",
								),
							]
						: []),
					...coded.flatMap((exit, index) => [
						index === 0 && data.length === 0
							? `Exit ${exit.code} is`
							: `, exit ${exit.code} is`,
						part(
							`exit:${exit.name}`,
							`Exit code ${exit.code}`,
							exit.name,
							"you",
						),
					]),
					...(other
						? [
								data.length || coded.length
									? ", other codes are"
									: "Every exit code is",
								part("exits-other", "Other exit codes", other.name, "you"),
							]
						: []),
				];
	return [
		[
			"Run",
			part(
				"command",
				"Command",
				short(firstLine(node.command), 40),
				"you",
				true,
			),
			"with",
			part(
				"secrets",
				"Secrets it gets",
				listed(secrets, "no secrets"),
				secrets.length ? "you" : "default",
			),
			". It prints",
			part(
				"stdout",
				"What it prints",
				node.stdout === "json" ? "JSON" : "text",
				setOr(node.stdout),
			),
			"as",
			outputPart(node),
		],
		answers,
		["It stops after", timeLimit(node, ctx)],
	];
}

export function toolSentence(
	node: NodeOf<"tool">,
	ctx: SentenceContext,
): Sentence {
	const args = Object.keys(node.arguments);
	return [
		[
			"Call",
			part("tool", "Tool", node.tool, "you", true),
			"of",
			part("connection", "Connection", node.connection, "you"),
			"with",
			part(
				"arguments",
				"Arguments",
				listed(args, "no arguments"),
				args.length ? "you" : "default",
			),
		],
		[
			"It gives back",
			outputPart(node),
			"and stops after",
			timeLimit(node, ctx),
		],
	];
}

export function webRequestSentence(
	node: NodeOf<"web-request">,
	ctx: SentenceContext,
): Sentence {
	const headers = Object.keys(node.headers ?? {}).length;
	return [
		[
			part("method", "Method", node.method, setOr(node.method)),
			part(
				"url",
				"Address",
				node.urlSecret
					? `the address in ${node.urlSecret}`
					: short(node.url ?? "", 40),
				"you",
				true,
			),
			"with",
			part(
				"headers",
				"Query, headers and body",
				headers === 0
					? "no headers"
					: `${headers} ${headers === 1 ? "header" : "headers"}`,
				headers ? "you" : "default",
			),
		],
		[
			"The body holds",
			outputPart(node),
			". It waits",
			part(
				"wait",
				"Answer wait",
				node.timeoutSeconds === undefined ? "30 s" : `${node.timeoutSeconds} s`,
				setOr(node.timeoutSeconds),
			),
			"for",
			part(
				"size",
				"Size limit",
				node.maxBytes === undefined
					? "up to 1 MB"
					: `up to ${Math.round(node.maxBytes / 1024)} KB`,
				setOr(node.maxBytes),
			),
			". It stops after",
			timeLimit(node, ctx),
		],
	];
}
