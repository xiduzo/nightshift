import type { RunRow } from "../../../../log";
import type { RunSummary } from "../../../../read";
import type { Starters } from "../../application/ports";

export function inMemoryStarters(selfName = "This computer") {
	const twin = {
		async summary(row: RunRow, device: { id: string; name: string }) {
			const here = device.id === row.walkerId;
			return {
				id: row.id,
				projectId: row.projectId,
				title: row.title,
				worktreePath: row.worktreePath,
				startedBy: row.startedBy ? { id: row.startedBy, name: null } : null,
				walker: { id: row.walkerId, name: selfName, thisDevice: true },
				device: {
					id: device.id,
					name: here ? selfName : device.name,
					thisDevice: here,
				},
			} as unknown as RunSummary;
		},
	};
	return twin satisfies Starters;
}

export type InMemoryStarters = ReturnType<typeof inMemoryStarters>;
