import { messageOf } from "@nightshift/refusal";
import { notReadLine } from "./secret-words";

export type KnownSecrets = {
	readonly personal: Map<string, number>;
	projectNamesOf(projectId: string): Set<string>;
	warnOnce(
		what: "listed" | "read",
		error: unknown,
		scope?: "Personal" | "Project",
	): void;
	answered(): void;
	personalChanged(): void;
	onPersonalChange(listener: () => void): () => void;
};

export function createKnownSecrets(
	warn: (line: string, error: unknown) => void,
): KnownSecrets {
	const personal = new Map<string, number>();
	const projectNames = new Map<string, Set<string>>();
	const listeners = new Set<() => void>();
	let lastWarning = "";
	return {
		personal,
		projectNamesOf(projectId) {
			let names = projectNames.get(projectId);
			if (!names) {
				names = new Set();
				projectNames.set(projectId, names);
			}
			return names;
		},
		warnOnce(what, error, scope = "Personal") {
			const reason = `${scope} ${what}: ${messageOf(error)}`;
			if (reason === lastWarning) return;
			lastWarning = reason;
			warn(notReadLine(what, scope), error);
		},
		answered() {
			lastWarning = "";
		},
		personalChanged() {
			for (const listener of listeners) listener();
		},
		onPersonalChange(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};
}
