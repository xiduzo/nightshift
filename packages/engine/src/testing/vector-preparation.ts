import type {
	VectorPreparationEvent,
	VectorPreparationState,
} from "../knowledge/search/domain/vector-states";

export function watchVectorPreparation() {
	const states = new Map<string, VectorPreparationState>();
	const events: VectorPreparationEvent[] = [];
	let wake: (() => void)[] = [];
	const stateOf = (projectId: string) => states.get(projectId) ?? "idle";
	return {
		events,
		stateOf,
		onEvent(event: VectorPreparationEvent): void {
			events.push(event);
			states.set(event.projectId, event.to);
			for (const resolve of wake) resolve();
			wake = [];
		},
		async until(
			projectId: string,
			until: (state: VectorPreparationState) => boolean,
		): Promise<VectorPreparationState> {
			while (!until(stateOf(projectId))) {
				await new Promise<void>((resolve) => wake.push(resolve));
			}
			return stateOf(projectId);
		},
		settled(projectId: string): Promise<VectorPreparationState> {
			return this.until(
				projectId,
				(state) => state !== "queued" && state !== "preparing",
			);
		},
	};
}
