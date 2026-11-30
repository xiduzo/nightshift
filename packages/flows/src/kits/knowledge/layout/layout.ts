const LEARNINGS_DIR = "learnings";
const EVALS_DIR = "evals";

export const PROPOSED_LEARNINGS_DIR = `${LEARNINGS_DIR}/proposed`;
export const ACCEPTED_LEARNINGS_DIR = `${LEARNINGS_DIR}/accepted`;
export const TRIAL_LEARNINGS_DIR = `${LEARNINGS_DIR}/trial`;
export const RETIRED_LEARNINGS_DIR = `${LEARNINGS_DIR}/retired`;
export const QUESTION_SET_FILE = `${EVALS_DIR}/questions.json`;
export const NOT_TOPICS_FILE = `${EVALS_DIR}/not-topics.json`;
export const KNOWLEDGE_INDEX_FILE = "INDEX.md";
export const KNOWLEDGE_SEARCH_FILE = ".search.sqlite";
export const KNOWLEDGE_RECONCILE_FILE = ".reconciled.json";
export const KNOWLEDGE_STAGING_SUFFIX = ".part";

export const KNOWLEDGE_OWN_FOLDERS: readonly string[] = [
	LEARNINGS_DIR,
	EVALS_DIR,
];

export const KNOWLEDGE_OWN_FOLDERS_WORDS = `${KNOWLEDGE_OWN_FOLDERS.join(" and ")} are Night Shift's own.`;

function isAt(path: string, folder: string): boolean {
	return path === folder || path.startsWith(`${folder}/`);
}

export function isKnowledgeOwnFolder(folder: string): boolean {
	return KNOWLEDGE_OWN_FOLDERS.some((own) => isAt(folder, own));
}

export function isProposedLearning(path: string): boolean {
	return isAt(path, PROPOSED_LEARNINGS_DIR);
}

export function isRetiredLearning(path: string): boolean {
	return isAt(path, RETIRED_LEARNINGS_DIR);
}

export function isQuestionSetPath(path: string): boolean {
	return isAt(path, EVALS_DIR);
}

export function isHiddenFromReaders(path: string): boolean {
	return (
		isProposedLearning(path) ||
		isAt(path, TRIAL_LEARNINGS_DIR) ||
		isRetiredLearning(path) ||
		isQuestionSetPath(path)
	);
}

const ID_START =
	"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

const ID = new RegExp(`^[${ID_START}][${ID_START}_-]*$`);

export function isKnowledgeId(id: string): boolean {
	return ID.test(id);
}

export function proposedLearningFileName(step: {
	runId: string;
	stepId?: string;
}): string {
	const { runId, stepId } = step;
	for (const id of [runId, ...(stepId === undefined ? [] : [stepId])]) {
		if (!isKnowledgeId(id)) throw new Error(`"${id}" is not an id.`);
	}
	return stepId === undefined ? `${runId}.md` : `${runId}.${stepId}.md`;
}

export function proposedLearningOf(
	name: string,
): { runId: string; stepId: string | null } | null {
	if (!name.endsWith(".md")) return null;
	const parts = name.slice(0, -3).split(".");
	const [runId, stepId, ...rest] = parts;
	if (runId === undefined || rest.length > 0 || !isKnowledgeId(runId))
		return null;
	if (stepId === undefined) return { runId, stepId: null };
	return isKnowledgeId(stepId) ? { runId, stepId } : null;
}

export const IS_PROPOSED_LEARNING_SHELL = `is_proposed_learning() {
	case "$1" in
		*[!${ID_START}_.-]*|[!${ID_START}]*|*.[!${ID_START}]*|*.*.*.md) return 1 ;;
		*.md) return 0 ;;
	esac
	return 1
}`;

export function proposedLearningAt(
	path: string,
): { id: string; runId: string; stepId: string | null } | null {
	const start = `${PROPOSED_LEARNINGS_DIR}/`;
	if (!path.startsWith(start)) return null;
	const id = path.slice(start.length);
	const step = proposedLearningOf(id);
	return step && { id, ...step };
}

export function toldLearningFileName(personId: string): string {
	const key = personId.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 64);
	return `told-${/[A-Za-z0-9]/.test(key) ? key : "person"}.md`;
}

export function knowledgeFoldersOf(paths: readonly string[]): string[] {
	const folders = new Set<string>();
	for (const path of paths) {
		const parts = path.split("/").slice(0, -1);
		for (let i = 1; i <= parts.length; i++) {
			folders.add(parts.slice(0, i).join("/"));
		}
	}
	return [...folders].sort();
}
