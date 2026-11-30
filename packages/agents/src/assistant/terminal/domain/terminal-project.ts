export type TerminalProject = {
	id: string;
	name: string;
	path: string | null;
	folder?: false;
};

export type ProjectChoice =
	| { kind: "found"; project: TerminalProject }
	| { kind: "unknown"; wanted: string }
	| { kind: "none" }
	| { kind: "ambiguous" };

const trimSlash = (path: string) => path.replace(/[/\\]+$/, "");

function within(folder: string, root: string): boolean {
	const f = trimSlash(folder);
	const r = trimSlash(root);
	return f === r || f.startsWith(`${r}/`) || f.startsWith(`${r}\\`);
}

export function projectOfFolder(
	projects: TerminalProject[],
	folder: string,
): TerminalProject | undefined {
	return projects
		.filter((p) => p.path !== null && within(folder, p.path))
		.sort((a, b) => (b.path?.length ?? 0) - (a.path?.length ?? 0))[0];
}

function match(
	projects: TerminalProject[],
	wanted: string,
): TerminalProject | undefined {
	const byId = projects.find((p) => p.id === wanted);
	if (byId) return byId;
	const named = projects.filter(
		(p) => p.name.toLowerCase() === wanted.toLowerCase(),
	);
	if (named.length === 1) return named[0];
	return projectOfFolder(projects, wanted);
}

export function chooseProject(
	projects: TerminalProject[],
	wanted: string | null,
	folder: string | null,
): ProjectChoice {
	const named = wanted?.trim() || null;
	if (named) {
		const found = match(projects, named);
		return found
			? { kind: "found", project: found }
			: { kind: "unknown", wanted: named };
	}
	const here = folder ? projectOfFolder(projects, folder) : undefined;
	if (here) return { kind: "found", project: here };
	if (projects.length === 1 && projects[0]) {
		return { kind: "found", project: projects[0] };
	}
	return projects.length === 0 ? { kind: "none" } : { kind: "ambiguous" };
}
