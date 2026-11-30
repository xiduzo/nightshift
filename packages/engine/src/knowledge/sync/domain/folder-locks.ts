export type KnowledgeFolderLocks = {
	inTurn<T>(root: string, change: () => Promise<T>): Promise<T>;
	turnsEnded(root: string): Promise<void>;
	hold(root: string): boolean;
	release(root: string): boolean;
	held(root: string): boolean;
};

export function createKnowledgeFolderLocks(): KnowledgeFolderLocks {
	const turns = new Map<string, Promise<unknown>>();
	const holds = new Map<string, number>();
	return {
		inTurn(root, change) {
			const before = turns.get(root) ?? Promise.resolve();
			const run = before.catch(() => {}).then(change);
			turns.set(root, run);
			const forget = () => {
				if (turns.get(root) === run) turns.delete(root);
			};
			run.then(forget, forget);
			return run;
		},
		async turnsEnded(root) {
			await turns.get(root)?.catch(() => {});
		},
		hold(root) {
			const held = holds.get(root) ?? 0;
			holds.set(root, held + 1);
			return held === 0;
		},
		release(root) {
			const left = (holds.get(root) ?? 1) - 1;
			if (left > 0) {
				holds.set(root, left);
				return false;
			}
			holds.delete(root);
			return true;
		},
		held: (root) => (holds.get(root) ?? 0) > 0,
	};
}
