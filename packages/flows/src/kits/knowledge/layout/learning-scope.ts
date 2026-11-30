import {
	ACCEPTED_LEARNINGS_DIR,
	KNOWLEDGE_STAGING_SUFFIX,
	RETIRED_LEARNINGS_DIR,
	TRIAL_LEARNINGS_DIR,
} from "./layout";

export type LearningScope =
	| { kind: "project" }
	| { kind: "flow"; flow: string }
	| { kind: "node"; flow: string; node: string };

export const PROJECT_SCOPE: LearningScope = { kind: "project" };

const FLOWS_DIR = "flows";
const NODES_DIR = "nodes";

const FLOW = "[a-z0-9][a-z0-9-]{0,59}";
const NODE = "[a-z][a-z0-9_]{0,39}";
const NODE_PATH = `${NODE}(?:/${NODE})*`;

const FLOW_NAME = new RegExp(`^${FLOW}$`);
const NODE_PATH_NAME = new RegExp(`^${NODE_PATH}$`);

export function isLearningScope(scope: LearningScope): boolean {
	if (scope.kind === "project") return true;
	if (!FLOW_NAME.test(scope.flow)) return false;
	return scope.kind === "flow" || NODE_PATH_NAME.test(scope.node);
}

export function sameLearningScope(a: LearningScope, b: LearningScope): boolean {
	return acceptedLearningDir(a) === acceptedLearningDir(b);
}

export function acceptedLearningDir(scope: LearningScope): string {
	if (!isLearningScope(scope)) {
		throw new Error("This is not a scope of a learning.");
	}
	if (scope.kind === "project") return ACCEPTED_LEARNINGS_DIR;
	const flow = `${ACCEPTED_LEARNINGS_DIR}/${FLOWS_DIR}/${scope.flow}`;
	return scope.kind === "flow" ? flow : `${flow}/${NODES_DIR}/${scope.node}`;
}

export function learningScopeAt(path: string): LearningScope | null {
	const start = `${ACCEPTED_LEARNINGS_DIR}/`;
	if (!path.startsWith(start)) return null;
	const parts = path.slice(start.length).split("/");
	const folders = parts.slice(0, -1);
	if (parts.at(-1) === "" || folders.includes("")) return null;
	const [flows, flow, nodes, ...node] = folders;
	if (flows !== FLOWS_DIR || flow === undefined) return PROJECT_SCOPE;
	const scope: LearningScope =
		nodes === undefined
			? { kind: "flow", flow }
			: { kind: "node", flow, node: node.join("/") };
	const known =
		(nodes === undefined || nodes === NODES_DIR) && isLearningScope(scope);
	return known ? scope : PROJECT_SCOPE;
}

function underOther(path: string, from: string, to: string): string | null {
	if (!path.startsWith(`${from}/`) || !path.endsWith(".md")) return null;
	const parts = path.slice(from.length + 1).split("/");
	if (parts.some((part) => part === "" || part.startsWith("."))) return null;
	return `${to}/${parts.join("/")}`;
}

export type LearningState = "accepted" | "trial" | "retired";

const STATE_DIRS: Record<LearningState, string> = {
	accepted: ACCEPTED_LEARNINGS_DIR,
	trial: TRIAL_LEARNINGS_DIR,
	retired: RETIRED_LEARNINGS_DIR,
};

export function learningPathIn(
	path: string,
	from: LearningState,
	to: LearningState,
): string | null {
	return underOther(path, STATE_DIRS[from], STATE_DIRS[to]);
}

const FLOW_LINE_START = "  For the flow ";
const NODE_LINE_START = "  For the node ";
const NODE_LINE_MIDDLE = " of the flow ";

const FLOW_LINE = new RegExp(`^${FLOW_LINE_START}(${FLOW})\\.\\s*$`);
const NODE_LINE = new RegExp(
	`^${NODE_LINE_START}(${NODE_PATH})${NODE_LINE_MIDDLE}(${FLOW})\\.\\s*$`,
);

export function scopeLine(scope: LearningScope): string {
	if (!isLearningScope(scope)) {
		throw new Error("This is not a scope of a learning.");
	}
	switch (scope.kind) {
		case "project":
			return "";
		case "flow":
			return `${FLOW_LINE_START}${scope.flow}.`;
		case "node":
			return `${NODE_LINE_START}${scope.node}${NODE_LINE_MIDDLE}${scope.flow}.`;
	}
}

export function scopeOfLine(line: string): LearningScope | null {
	const flow = FLOW_LINE.exec(line);
	if (flow?.[1]) return { kind: "flow", flow: flow[1] };
	const node = NODE_LINE.exec(line);
	if (node?.[1] && node[2]) {
		return { kind: "node", flow: node[2], node: node[1] };
	}
	return null;
}

const FLOW_LINE_ERE = `^${FLOW_LINE_START}(${FLOW})\\.[[:space:]]*$`;
const NODE_LINE_ERE = `^${NODE_LINE_START}(${NODE}(/${NODE})*)${NODE_LINE_MIDDLE}(${FLOW})\\.[[:space:]]*$`;

export const LEARNING_SCOPE_DIR_SHELL = `learning_scope_dir() {
	printf '%s\\n' "$1" | sed -n -E \\
		-e 's|${FLOW_LINE_ERE}|${FLOWS_DIR}/\\1|p' \\
		-e 's|${NODE_LINE_ERE}|${FLOWS_DIR}/\\3/${NODES_DIR}/\\1|p'
}`;

const CHANGE_LINE_ERE =
	"^  (Replaces|Retires) the kept note [0-9a-f]{16}\\.[[:space:]]*$";
const CHANGE_LINES = '"  Replaces the kept note "*|"  Retires the kept note "*';

const WAITS_LINE_START = "  Waits for a person: ";

const SCOPE_LINE_STARTS: readonly string[] = [FLOW_LINE_START, NODE_LINE_START];

const SCOPE_LINES = SCOPE_LINE_STARTS.map((start) => `"${start}"*`).join("|");

export const KEEP_LEARNING_FILE_SHELL = `${LEARNING_SCOPE_DIR_SHELL}
keep_note() {
	[ -n "$note" ] || return 0
	if [ -n "$changes" ]; then
		waits="$waits$note
$under"
	else
		mkdir -p "$accepted/$dir"
		if [ ! -e "$accepted/$dir/$name" ] && [ -n "$preface" ]; then
			printf '%s\n\n' "$preface" > "$accepted/$dir/$name"
		fi
		printf '%s\n' "$note" >> "$accepted/$dir/$name"
	fi
	note=""; under=""; changes=""
}
keep_file() {
	mkdir -p "$accepted"
	if ! grep -q -E '${FLOW_LINE_ERE}|${NODE_LINE_ERE}|${CHANGE_LINE_ERE}|^${WAITS_LINE_START}' "$proposed/$name"; then
		cat "$proposed/$name" >> "$accepted/$name"
		rm -f "$proposed/$name"
		return 0
	fi
	preface=""; blank=""; note=""; under=""; changes=""; waits=""; dir="."; started=""
	while IFS= read -r line || [ -n "$line" ]; do
		case "$line" in
			"- "*) keep_note; note="$line"; dir="."; started=1 ;;
			${CHANGE_LINES}) [ -z "$note" ] || { changes=1; under="$under$line
"; } ;;
			"${WAITS_LINE_START}"*) [ -z "$note" ] || under="$under$line
" ;;
			${SCOPE_LINES}) scoped=$(learning_scope_dir "$line"); [ -z "$scoped" ] || [ -z "$note" ] || dir="$scoped"
				[ -z "$note" ] || under="$under$line
" ;;
			*) [ -n "$started" ] && continue
				case "$line" in
					*[![:space:]]*) preface="$preface$blank$line"; blank="
" ;;
					*) [ -z "$preface" ] || blank="$blank
" ;;
				esac ;;
		esac
	done < "$proposed/$name"
	keep_note
	if [ -z "$waits" ]; then
		rm -f "$proposed/$name"
		return 0
	fi
	{
		[ -z "$preface" ] || printf '%s\n\n' "$preface"
		printf '%s' "$waits"
	} > "$proposed/$name${KNOWLEDGE_STAGING_SUFFIX}"
	mv -f "$proposed/$name${KNOWLEDGE_STAGING_SUFFIX}" "$proposed/$name"
}`;
