export type FolderChecks = {
	start(projectId: string, check: () => Promise<unknown>): void;
};

export function folderChecks(): FolderChecks {
	const again = new Map<string, boolean>();
	function run(projectId: string, check: () => Promise<unknown>) {
		again.set(projectId, false);
		void check()
			.catch(() => null)
			.then(() => {
				const more = again.get(projectId);
				again.delete(projectId);
				if (more) run(projectId, check);
			});
	}
	return {
		start(projectId, check) {
			if (again.has(projectId)) again.set(projectId, true);
			else run(projectId, check);
		},
	};
}
