import {
	ACCEPTED_LEARNINGS_DIR,
	KNOWLEDGE_STAGING_SUFFIX,
	RETIRED_LEARNINGS_DIR,
} from "./layout";

/**
 * The scope of a learning: where a kept note holds (ADR 47). A note of a
 * project reaches every Agent step of the project, a note of a flow the
 * steps of the runs that started from that flow, and a note of a node the
 * steps of that node.
 *
 * A node is named as the memory of a Since last run node names one
 * (`node_memory`): the run's top flow, and the node's path, the Subflow
 * nodes from the top flow and then the node, joined with "/".
 *
 * A kept note has its scope in the PATH of its file, never in its text:
 *
 * | Scope   | Folder                                                   |
 * | ------- | -------------------------------------------------------- |
 * | project | `learnings/accepted/`                                    |
 * | flow    | `learnings/accepted/flows/<flow>/`                       |
 * | node    | `learnings/accepted/flows/<flow>/nodes/<node>/.../`      |
 *
 * A note that waits has its proposed scope on a line under it
 * (`scopeLine`). These names and words are on the disk of every Device,
 * in the Space's document and in the shell of the review kit.
 * `layout.test.ts` pins them.
 */
export type LearningScope =
	| { kind: "project" }
	| { kind: "flow"; flow: string }
	| { kind: "node"; flow: string; node: string };

/** The scope of a note that names none, and of a file directly in `learnings/accepted/`. */
export const PROJECT_SCOPE: LearningScope = { kind: "project" };

/** The folder of `learnings/accepted/` that holds the folders of the flows. */
const FLOWS_DIR = "flows";
/** The folder of a flow's folder that holds the folders of its nodes. */
const NODES_DIR = "nodes";

/** A flow file's name, as `flowNameSchema` has it. Spelled out: the shell of the review kit uses it too. */
const FLOW = "[a-z0-9][a-z0-9-]{0,59}";
/** A node id, as `nodeIdSchema` has it. */
const NODE = "[a-z][a-z0-9_]{0,39}";
/** A node's path: node ids joined with "/". */
const NODE_PATH = `${NODE}(?:/${NODE})*`;

const FLOW_NAME = new RegExp(`^${FLOW}$`);
const NODE_PATH_NAME = new RegExp(`^${NODE_PATH}$`);

/** Whether a scope names a flow and a node as their rules have them: nothing that could leave the folder. */
export function isLearningScope(scope: LearningScope): boolean {
	if (scope.kind === "project") return true;
	if (!FLOW_NAME.test(scope.flow)) return false;
	return scope.kind === "flow" || NODE_PATH_NAME.test(scope.node);
}

/** Whether two scopes are the same one. */
export function sameLearningScope(a: LearningScope, b: LearningScope): boolean {
	return acceptedLearningDir(a) === acceptedLearningDir(b);
}

/**
 * The folder that keeps the notes of a scope. Refuses a scope whose flow
 * or node could leave the folder.
 */
export function acceptedLearningDir(scope: LearningScope): string {
	if (!isLearningScope(scope)) {
		throw new Error("This is not a scope of a learning.");
	}
	if (scope.kind === "project") return ACCEPTED_LEARNINGS_DIR;
	const flow = `${ACCEPTED_LEARNINGS_DIR}/${FLOWS_DIR}/${scope.flow}`;
	return scope.kind === "flow" ? flow : `${flow}/${NODES_DIR}/${scope.node}`;
}

/**
 * The scope of a kept file, by its path in the knowledge folder. A file
 * directly in `learnings/accepted/` is of the project, and so is a file in
 * a folder that is no flow's or node's. Null: the path is not a file in
 * `learnings/accepted/`.
 */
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

/**
 * The same path under another of the two folders. Null: the path is no
 * file of `from`, or a part of it could leave the folder.
 */
function underOther(path: string, from: string, to: string): string | null {
	if (!path.startsWith(`${from}/`) || !path.endsWith(".md")) return null;
	const parts = path.slice(from.length + 1).split("/");
	if (parts.some((part) => part === "" || part.startsWith("."))) return null;
	return `${to}/${parts.join("/")}`;
}

/**
 * Where a kept file's notes go when a person retires them (ADR 48): the
 * same path under `learnings/retired/`, so a restore puts a note back at
 * its scope. Null: the path is no kept file.
 */
export function retiredLearningPath(keptPath: string): string | null {
	return underOther(keptPath, ACCEPTED_LEARNINGS_DIR, RETIRED_LEARNINGS_DIR);
}

/** The kept file a retired file's notes came from: `retiredLearningPath` back. Null: the path is no retired file. */
export function keptLearningPath(retiredPath: string): string | null {
	return underOther(retiredPath, RETIRED_LEARNINGS_DIR, ACCEPTED_LEARNINGS_DIR);
}

const FLOW_LINE_START = "  For the flow ";
const NODE_LINE_START = "  For the node ";
const NODE_LINE_MIDDLE = " of the flow ";

const FLOW_LINE = new RegExp(`^${FLOW_LINE_START}(${FLOW})\\.\\s*$`);
const NODE_LINE = new RegExp(
	`^${NODE_LINE_START}(${NODE_PATH})${NODE_LINE_MIDDLE}(${FLOW})\\.\\s*$`,
);

/**
 * The line under a note that waits, which says the scope it is proposed
 * for. It does not start with `- `, so no reader counts it as a note.
 * Empty for the project: a note with no such line is of the project.
 */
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

/** The scope a line says (`scopeLine`), or null: the line is no scope line. */
export function scopeOfLine(line: string): LearningScope | null {
	const flow = FLOW_LINE.exec(line);
	if (flow?.[1]) return { kind: "flow", flow: flow[1] };
	const node = NODE_LINE.exec(line);
	if (node?.[1] && node[2]) {
		return { kind: "node", flow: node[2], node: node[1] };
	}
	return null;
}

/** `FLOW_LINE` and `NODE_LINE` as the sed and the grep of a shell read them: no `(?:`. */
const FLOW_LINE_ERE = `^${FLOW_LINE_START}(${FLOW})\\.[[:space:]]*$`;
const NODE_LINE_ERE = `^${NODE_LINE_START}(${NODE}(/${NODE})*)${NODE_LINE_MIDDLE}(${FLOW})\\.[[:space:]]*$`;

/**
 * `scopeOfLine` and `acceptedLearningDir` in the shell of the review kit:
 * `learning_scope_dir "$line"` prints the folder under `learnings/accepted/`
 * for the scope a line says (`flows/<flow>` or `flows/<flow>/nodes/<node>`),
 * and nothing for any other line. The kit's Keep runs where no TypeScript
 * does, so the rule has this second form, next to the first.
 * `learnings-kit.test.ts` of the engine and `layout.test.ts` run both. The
 * patterns let no `.` through, so no folder it prints leaves the folder.
 */
export const LEARNING_SCOPE_DIR_SHELL = `learning_scope_dir() {
	printf '%s\\n' "$1" | sed -n -E \\
		-e 's|${FLOW_LINE_ERE}|${FLOWS_DIR}/\\1|p' \\
		-e 's|${NODE_LINE_ERE}|${FLOWS_DIR}/\\3/${NODES_DIR}/\\1|p'
}`;

/**
 * The line under a note that proposes a change to a kept note
 * (`changeLine` of the learning file, ADR 48), as the grep of a shell
 * reads it, and the start of such a line as a `case` pattern. The second
 * form of that rule: `learnings-kit.test.ts` of the engine runs both.
 */
const CHANGE_LINE_ERE =
	"^  (Replaces|Retires) the kept note [0-9a-f]{16}\\.[[:space:]]*$";
const CHANGE_LINES = '"  Replaces the kept note "*|"  Retires the kept note "*';

/** What a scope line starts with, as a shell `case` pattern and a grep read it. */
const SCOPE_LINE_STARTS: readonly string[] = [FLOW_LINE_START, NODE_LINE_START];

/** A `case` pattern for the line of a note's scope. */
const SCOPE_LINES = SCOPE_LINE_STARTS.map((start) => `"${start}"*`).join("|");

/**
 * Keep in the shell of the review kit, for one file the Gate showed
 * (`keep_file`, with the file's name in `$name` and the folders in
 * `$proposed` and `$accepted`). It keeps the notes and takes the file out
 * of `learnings/proposed/`. A file with no line of a scope and no line of
 * a change goes whole to `learnings/accepted/`, as it is. Else each note
 * goes to the file of its scope (`learning_scope_dir`), under the lines
 * before the first note when that file is new: the second form of the
 * keep of `settleLearning`. A function, so its variables do not meet the
 * loop's.
 *
 * The shell changes no kept note (ADR 48), and it loses no change a note
 * proposes. A note that replaces or retires a kept note is not kept: it
 * stays in the file in `learnings/proposed/`, with the lines of its scope
 * and its change and under the lines before the first note. A person
 * decides it on the Knowledge page. The file is written whole
 * (`.part`, then a rename), and goes only when no such note is left.
 */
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
	if ! grep -q -E '${FLOW_LINE_ERE}|${NODE_LINE_ERE}|${CHANGE_LINE_ERE}' "$proposed/$name"; then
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
