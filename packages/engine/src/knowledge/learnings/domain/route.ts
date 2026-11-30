import type {
	FlowSources,
	LearningMode,
	LearningScope,
	NoteChange,
	NoteOrigin,
	WaitReason,
} from "@nightshift/flows";

export type NoteRoute =
	| { to: "nowhere" }
	| { to: "trial" }
	| { to: "wrong"; id: string }
	| { to: "proposed"; waits?: WaitReason };

export type RoutedNote = {
	scope: LearningScope;
	change?: NoteChange | null;
};

export function routeNote(
	note: RoutedNote,
	facts: {
		mode: LearningMode;
		readOutside: boolean;
		target: NoteOrigin | null;
	},
): NoteRoute {
	if (facts.mode === "off") return { to: "nowhere" };
	if (facts.mode !== "auto") return { to: "proposed" };
	if (facts.readOutside) return { to: "proposed", waits: "outside-text" };
	if (note.change && facts.target === "told") {
		return { to: "proposed", waits: "told-note" };
	}
	if (note.change?.kind === "retires") {
		return facts.target === "learned"
			? { to: "wrong", id: note.change.id }
			: { to: "proposed", waits: "retires" };
	}
	if (note.scope.kind === "project") {
		return { to: "proposed", waits: "project-scope" };
	}
	return { to: "trial" };
}

export type ReadEvent = {
	type: string;
	name?: unknown;
	input?: unknown;
	command?: unknown;
};

const OUTSIDE_TOOL = /web|fetch|browse|codesearch|^url$/;

const MCP_TOOL = /^mcp__([^_]+(?:_[^_]+)*)__/;
const OWN_SERVERS: ReadonlySet<string> = new Set(["tanstack", "nightshift"]);

const KNOWLEDGE_READ = /(?:^|_)read_knowledge$/;

export type OutsideFacts = {
	outsideKnowledge?: boolean;
};

const FETCHING_COMMAND = /\b(?:curl|wget)\b|https?:\/\//i;

function commandOf(input: unknown): string {
	if (typeof input === "string") return input;
	if (typeof input !== "object" || input === null) return "";
	const { command, cmd } = input as { command?: unknown; cmd?: unknown };
	const said = command ?? cmd;
	if (typeof said === "string") return said;
	return Array.isArray(said) ? said.join(" ") : "";
}

export function isOutsideRead(
	event: ReadEvent,
	facts: OutsideFacts = {},
): boolean {
	switch (event.type) {
		case "web-request":
			return true;
		case "command-start":
			return FETCHING_COMMAND.test(commandOf(event.command));
		case "tool-start":
		case "tool-end": {
			const name = typeof event.name === "string" ? event.name : "";
			if (facts.outsideKnowledge && KNOWLEDGE_READ.test(name)) return true;
			const server = MCP_TOOL.exec(name)?.[1];
			if (server !== undefined) {
				if (!OWN_SERVERS.has(server)) return true;
				return OUTSIDE_TOOL.test(name.replace(MCP_TOOL, "").toLowerCase());
			}
			return (
				OUTSIDE_TOOL.test(name.toLowerCase()) ||
				FETCHING_COMMAND.test(commandOf(event.input))
			);
		}
		default:
			return false;
	}
}

export function readOutsideText(
	events: Iterable<ReadEvent>,
	facts: OutsideFacts = {},
): boolean {
	for (const event of events) {
		if (isOutsideRead(event, facts)) return true;
	}
	return false;
}

const OUTSIDE_KITS: ReadonlySet<string> = new Set([
	"kit:knowledge/web",
	"kit:knowledge/agent",
]);

export function hasOutsideSource(flows: FlowSources): boolean {
	return Object.values(flows).some((source) => {
		const nodes =
			"json" in source
				? (source.json as { nodes?: unknown } | null)?.nodes
				: [];
		return (
			Array.isArray(nodes) &&
			nodes.some((node: { type?: unknown; flow?: unknown } | null) => {
				return (
					node?.type === "call" &&
					typeof node.flow === "string" &&
					OUTSIDE_KITS.has(node.flow)
				);
			})
		);
	});
}
