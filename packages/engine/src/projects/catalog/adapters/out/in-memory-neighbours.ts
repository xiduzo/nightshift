import type { RunStatus } from "../../../../run-status";
import type { HostRelay, ProjectRuns } from "../../application/ports";

export function inMemoryHostRelay() {
	let next = 0;
	const asked: string[] = [];
	const relay = {
		asked,
		async addClone(input: {
			spaceId: string;
			projectId: string;
			deviceId: string;
			deviceName: string;
		}) {
			asked.push(`addClone ${input.spaceId} ${input.projectId}`);
		},
		async addProject(input: { spaceId: string; name: string; remote: string }) {
			asked.push(`addProject ${input.spaceId} ${input.remote}`);
			return { projectId: `hosted-${++next}` };
		},
		async addWithoutFolder(input: { spaceId: string; name: string }) {
			asked.push(`addWithoutFolder ${input.spaceId} ${input.name}`);
			return { projectId: `hosted-${++next}` };
		},
	};
	return relay satisfies HostRelay;
}

export function inMemoryProjectRuns() {
	const runs = new Map<string, { projectId: string; status: RunStatus }>();
	const active = new Set<string>();
	const twin = {
		add(runId: string, projectId: string, status: RunStatus = "running") {
			runs.set(runId, { projectId, status });
		},
		activate(runId: string) {
			active.add(runId);
		},
		async runIds(projectId: string) {
			return [...runs]
				.filter(([, run]) => run.projectId === projectId)
				.map(([id]) => id);
		},
		isActive: (runId: string) => active.has(runId),
		async status(runId: string) {
			return runs.get(runId)?.status ?? "running";
		},
	};
	return twin satisfies ProjectRuns;
}
