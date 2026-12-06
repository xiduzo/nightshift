import { holdFolder } from "../../application/hold-folder";
import { reconcileFolder } from "../../application/reconcile-folder";
import { reconcileUnlessHeld } from "../../application/reconcile-unless-held";
import { removeSourceFolder } from "../../application/remove-source-folder";
import { contentHash } from "../../domain/entry";
import { lateProjectSpaces } from "../../test-support";
import { inMemorySyncPorts } from "./in-memory-neighbours";

export function inMemorySync() {
	const ports = { ...inMemorySyncPorts(), spaces: lateProjectSpaces() };
	const reconcileOne = reconcileFolder(ports);
	const bound = {
		...ports,
		reconcile: (projectId: string) => reconcileOne({ projectId }),
	};
	const hold = holdFolder(bound);
	const unlessHeld = reconcileUnlessHeld(bound);
	const removeFolder = removeSourceFolder(bound);
	const { spaces } = ports;
	const holds: string[] = [];
	return {
		...ports,
		holds,
		async publish(
			projectId: string,
			path: string,
			text: string,
			changedAt = 1,
			at: "here" | "host" | "nowhere" = "here",
		) {
			const content = new TextEncoder().encode(text);
			const sha256 = contentHash(content);
			const entry = {
				sha256,
				size: content.length,
				changedAt,
				deviceId: "desktop",
			};
			const document = await ports.documents.open(projectId);
			await document.apply({ set: [[path, entry]] });
			const spaceId = (await spaces.spaceOf(projectId)) ?? "";
			const ref = { kind: "content", spaceId, sha256 } as const;
			if (at === "here") ports.archive.keepHere(ref, content);
			if (at === "host")
				ports.archive.host.set(`${spaceId}/${sha256}`, content);
		},
		status: {
			spaceOf: spaces.spaceOf,
			isShared: spaces.isShared,
		},
		reconciler: {
			reconcileUnlessHeld: (projectId: string) => unlessHeld({ projectId }),
			removeFolder: (projectId: string, folder: string) =>
				removeFolder({ projectId, folder }),
			async startStep(projectId: string) {
				holds.push(`hold ${projectId}`);
				const started = await hold({ projectId });
				return {
					snapshot: started.snapshot,
					done: async () => {
						await started.done();
						holds.push(`done ${projectId}`);
					},
				};
			},
		},
	};
}
