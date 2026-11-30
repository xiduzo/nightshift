import type { KnowledgeMeaning, KnowledgeMeaningReady } from "./meaning";

export type VectorPreparationState =
	| "idle"
	| "queued"
	| "preparing"
	| "failed"
	| "ready";

export type VectorPreparationEvent = {
	projectId: string;
	from: VectorPreparationState;
	to: VectorPreparationState;
	at: number;
	error?: unknown;
};

export const RETRY_MS = 60_000;

type Project = {
	state: VectorPreparationState;
	behind: boolean;
	failedAt: number;
};

export type VectorStates = ReturnType<typeof createVectorStates>;

export function createVectorStates(
	onEvent?: (event: VectorPreparationEvent) => void,
) {
	const projects = new Map<string, Project>();
	let queue: Promise<void> = Promise.resolve();
	let lastReady: KnowledgeMeaningReady | null = null;

	function projectOf(projectId: string): Project {
		let project = projects.get(projectId);
		if (!project) {
			project = { state: "idle", behind: false, failedAt: 0 };
			projects.set(projectId, project);
		}
		return project;
	}

	function move(
		projectId: string,
		to: VectorPreparationState,
		at: number,
		error?: unknown,
	): void {
		const project = projectOf(projectId);
		const from = project.state;
		project.state = to;
		onEvent?.({
			projectId,
			from,
			to,
			at,
			...(error !== undefined ? { error } : {}),
		});
	}

	return {
		projectOf,
		move,
		mayQueue(projectId: string, at: number): boolean {
			const project = projectOf(projectId);
			return (
				project.state === "idle" ||
				(project.state === "failed" && at - project.failedAt >= RETRY_MS)
			);
		},
		enqueue(work: () => Promise<void>): void {
			queue = queue.then(work);
		},
		sectionsChanged(projectId: string, at: number): void {
			const project = projectOf(projectId);
			if (project.state === "ready") move(projectId, "idle", at);
			else if (project.state === "preparing") project.behind = true;
		},
		vectorsGone(at: number): void {
			for (const [projectId, project] of projects) {
				if (project.state === "ready" || project.state === "failed") {
					move(projectId, "idle", at);
				} else if (project.state === "preparing") {
					project.behind = true;
				}
			}
		},
		stateOf: (projectId: string): VectorPreparationState =>
			projects.get(projectId)?.state ?? "idle",
		heardReady(
			ready: KnowledgeMeaningReady,
			model: Pick<KnowledgeMeaning, "model" | "where">,
		): string | null {
			const changed =
				ready !== lastReady && (lastReady !== null || ready !== "ready");
			lastReady = ready;
			if (!changed) return null;
			return ready === "ready"
				? `Knowledge search finds by meaning again, with ${model.model}.`
				: ready === "downloading"
					? `Knowledge search finds by words only while ${model.model} downloads.`
					: ready === "no-model"
						? `Knowledge search finds by words only: Ollama does not have ${model.model}. Download it on the Settings page.`
						: `Knowledge search finds by words only: Ollama does not answer${model.where ? ` at ${model.where}` : " on this computer"}.`;
		},
	};
}

export async function readinessOf(
	model: Pick<KnowledgeMeaning, "model" | "where" | "ready">,
	states: Pick<VectorStates, "heardReady">,
	log: (line: string) => void,
): Promise<KnowledgeMeaningReady> {
	const ready = await model.ready();
	const line = states.heardReady(ready, model);
	if (line) log(line);
	return ready;
}
