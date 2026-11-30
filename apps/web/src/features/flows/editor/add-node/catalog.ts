import {
	kitList,
	NEW_NODE_TAKES,
	NODE_FAMILIES,
	NODE_FAMILY,
	NODE_FAMILY_LABEL,
	type NodeFamily,
	VALUE_PRESETS,
	type ValuePresetName,
} from "@nightshift/flows";
import {
	ArrowDownWideNarrowIcon,
	Columns3Icon,
	CopyMinusIcon,
	FunnelIcon,
	ListStartIcon,
	type LucideIcon,
} from "lucide-react";
import { NODE_TYPE, type PaletteItem, paletteMeta } from "../../canvas";

const ITEMS: PaletteItem[] = [
	"agent",
	"command",
	"tool",
	"web-request",
	"gate",
	"branch",
	"value",
	"since-last-run",
	"convert",
	"wait",
	"lease",
	"service",
	"call",
	"join",
	"end",
];

export function paletteFamily(item: PaletteItem): NodeFamily {
	return item === "gate" || item === "branch"
		? NODE_FAMILY.decision
		: NODE_FAMILY[item];
}

export const PALETTE: readonly PaletteItem[] = NODE_FAMILIES.flatMap((family) =>
	ITEMS.filter((item) => paletteFamily(item) === family),
);

export type Takes = "nothing" | "value";

export type CatalogAdd =
	| { kind: "node"; item: PaletteItem }
	| { kind: "preset"; preset: ValuePresetName }
	| {
			kind: "kit";
			flow: string;
			from?: { projectId: string; project: string };
	  };

export type CatalogEntry = {
	key: string;
	family: NodeFamily;
	takes: Takes;
	label: string;
	blurb: string;
	icon: LucideIcon;
	keywords: readonly string[];
	badge?: string;
	needsFolder?: true;
	add: CatalogAdd;
};

export const NEEDS_FOLDER = "Needs a project with a folder.";

export function offHere(entry: CatalogEntry, folder: boolean): boolean {
	return !folder && entry.needsFolder === true;
}

const NODE_KEYWORDS: Record<PaletteItem, readonly string[]> = {
	agent: ["ai", "llm", "model", "assistant", "task", "prompt", "research"],
	command: ["shell", "script", "bash", "terminal", "cli", "program", "run"],
	tool: ["mcp", "server", "integration", "call"],
	"web-request": [
		"http",
		"api",
		"fetch",
		"get",
		"post",
		"url",
		"rest",
		"download",
		"webhook",
	],
	gate: ["approve", "approval", "ask", "person", "human", "review", "confirm"],
	branch: ["if", "else", "condition", "rule", "switch", "route", "check"],
	value: ["data", "json", "set", "compute", "expression", "transform", "map"],
	"since-last-run": [
		"new",
		"changed",
		"diff",
		"compare",
		"remember",
		"memory",
		"dedupe",
		"threshold",
		"watch",
	],
	convert: [
		"csv",
		"yaml",
		"json",
		"xml",
		"rss",
		"atom",
		"feed",
		"html",
		"text",
		"markdown",
		"table",
		"format",
	],
	wait: ["delay", "sleep", "pause", "timer", "until", "poll", "signal"],
	lease: ["lock", "one at a time", "queue", "turn", "mutex"],
	service: ["server", "docker", "compose", "stack", "start", "stop"],
	call: ["subflow", "flow", "kit", "reuse", "loop", "each", "repeat"],
	join: ["merge", "parallel", "together", "all", "first"],
	end: ["stop", "finish", "done", "exit", "result"],
};

const PRESET_LOOK: Record<
	ValuePresetName,
	{ icon: LucideIcon; keywords: readonly string[] }
> = {
	filter: { icon: FunnelIcon, keywords: ["where", "keep", "match", "only"] },
	pick: { icon: Columns3Icon, keywords: ["select", "fields", "columns"] },
	sort: { icon: ArrowDownWideNarrowIcon, keywords: ["order", "rank"] },
	limit: { icon: ListStartIcon, keywords: ["first", "top", "take", "cut"] },
	unique: {
		icon: CopyMinusIcon,
		keywords: ["dedupe", "distinct", "duplicates", "unique"],
	},
};

export function firstSentence(text: string | undefined): string {
	const trimmed = text?.trim() ?? "";
	return trimmed.match(/^.*?[.!?](?=\s|$)/s)?.[0] ?? trimmed;
}

export const SUBFLOW_ICON: LucideIcon = NODE_TYPE.call.icon;

export const CATALOG: readonly CatalogEntry[] = [
	...PALETTE.map((item): CatalogEntry => {
		const { label, blurb, icon } = paletteMeta(item);
		return {
			key: item,
			family: paletteFamily(item),
			takes: NEW_NODE_TAKES[item],
			label,
			blurb,
			icon,
			keywords: NODE_KEYWORDS[item],
			add: { kind: "node", item },
		};
	}),
	...VALUE_PRESETS.map(
		(preset): CatalogEntry => ({
			key: `preset-${preset.name}`,
			family: NODE_FAMILY.value,
			takes: "value",
			label: preset.label,
			blurb: preset.description,
			icon: PRESET_LOOK[preset.name].icon,
			keywords: [
				"value",
				"preset",
				"list",
				...PRESET_LOOK[preset.name].keywords,
			],
			add: { kind: "preset", preset: preset.name },
		}),
	),
	...kitList().map(
		(kit): CatalogEntry => ({
			key: kit.name,
			family: kit.family,
			takes: "nothing",
			label: kit.label,
			blurb: firstSentence(kit.flow.description),
			icon: SUBFLOW_ICON,
			keywords: [
				"kit",
				"subflow",
				...kit.name.replace(/^kit:/, "").split(/[/-]/),
			],
			badge: "Kit",
			...(kit.needsFolder ? { needsFolder: true as const } : {}),
			add: { kind: "kit", flow: kit.name },
		}),
	),
];

export type CatalogFamily = {
	family: NodeFamily;
	nodes: readonly CatalogEntry[];
	kits: readonly CatalogEntry[];
};

export function matchesSearch(entry: CatalogEntry, query: string): boolean {
	const words = query.trim().toLowerCase();
	if (!words) return true;
	return [entry.label, NODE_FAMILY_LABEL[entry.family], ...entry.keywords].some(
		(word) => word.toLowerCase().includes(words),
	);
}

export function catalogFamilies(
	entries: readonly CatalogEntry[],
	query = "",
): CatalogFamily[] {
	return NODE_FAMILIES.flatMap((family) => {
		const found = entries.filter(
			(entry) => entry.family === family && matchesSearch(entry, query),
		);
		const nodes = found.filter((entry) => entry.add.kind !== "kit");
		const kits = found.filter((entry) => entry.add.kind === "kit");
		return found.length > 0 ? [{ family, nodes, kits }] : [];
	});
}

export function isPaletteItem(value: unknown): value is PaletteItem {
	return (PALETTE as readonly unknown[]).includes(value);
}
