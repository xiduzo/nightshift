import { KNOWLEDGE_SOURCE_KINDS } from "@nightshift/flows";

export type ReadinessStepId =
	| "git"
	| "folder"
	| "commit"
	| "identity"
	| "tools";
export type ReadinessStatus = "ok" | "failed" | "skipped";
export type ReadinessFix =
	| "install-git"
	| "use-top-folder"
	| "set-up-git"
	| "install-tools";

export type ToolsInstall =
	| { kind: "command"; command: string }
	| { kind: "manual"; url: string };

export type ReadinessStep = {
	id: ReadinessStepId;
	status: ReadinessStatus;
	problem: string | null;
	fix: ReadinessFix | null;
};

export type ProjectReadiness = {
	path: string;
	ready: boolean;
	topLevel: string | null;
	needsIdentity: boolean;
	steps: ReadinessStep[];
	toolsInstall: ToolsInstall | null;
};

export type ToolsDeps = {
	which(name: string): string | null;
	platform: string;
};

export const NO_GIT = "Git is not installed on this computer.";
export const NO_SUCH_FOLDER = "This folder does not exist.";
export const NOT_A_REPOSITORY = "This folder does not use git yet.";
export const NO_COMMIT =
	"The project has no commits yet. Each run starts from a commit.";
export const NO_IDENTITY =
	"Git needs your name and email for the first commit.";

export function insideProject(topLevel: string): string {
	return `This folder is inside the project at ${topLevel}. Add that folder instead.`;
}

export const STARTER_GITIGNORE = `.DS_Store
node_modules/
.env
.env.local
.env.*.local
`;

const TOOL_INSTALLERS: Partial<
	Record<string, { program: string; command: (names: string[]) => string }[]>
> = {
	darwin: [{ program: "brew", command: (n) => `brew install ${n.join(" ")}` }],
	linux: [
		{
			program: "apt-get",
			command: (n) => `sudo apt-get install ${n.join(" ")}`,
		},
		{ program: "dnf", command: (n) => `sudo dnf install ${n.join(" ")}` },
		{ program: "apk", command: (n) => `sudo apk add ${n.join(" ")}` },
		{ program: "pacman", command: (n) => `sudo pacman -S ${n.join(" ")}` },
		{ program: "zypper", command: (n) => `sudo zypper install ${n.join(" ")}` },
		{ program: "brew", command: (n) => `brew install ${n.join(" ")}` },
	],
	win32: [
		{
			program: "winget",
			command: (n) =>
				n
					.map((name) => `winget install --id ${WINGET_IDS[name] ?? name} -e`)
					.join(" && "),
		},
	],
};
const WINGET_IDS: Record<string, string> = {
	jq: "jqlang.jq",
	curl: "cURL.cURL",
};
const DOWNLOADS: Record<string, string> = {
	jq: "https://jqlang.org/download/",
	curl: "https://curl.se/download.html",
};

function listed(names: readonly string[]): string {
	if (names.length <= 1) return names.join("");
	return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export const ok = (id: ReadinessStepId): ReadinessStep => ({
	id,
	status: "ok",
	problem: null,
	fix: null,
});
export const skipped = (id: ReadinessStepId): ReadinessStep => ({
	id,
	status: "skipped",
	problem: null,
	fix: null,
});
export const failed = (
	id: ReadinessStepId,
	problem: string,
	fix: ReadinessFix | null,
): ReadinessStep => ({ id, status: "failed", problem, fix });

export function checkTools(deps: ToolsDeps): {
	step: ReadinessStep;
	install: ToolsInstall | null;
} {
	const missing = [
		...new Set(KNOWLEDGE_SOURCE_KINDS.flatMap((kind) => kind.programs)),
	]
		.filter((name) => deps.which(name) === null)
		.sort();
	if (missing.length === 0) return { step: ok("tools"), install: null };
	const sources = KNOWLEDGE_SOURCE_KINDS.filter((kind) =>
		kind.programs.some((name) => missing.includes(name)),
	).map((kind) => kind.label);
	const one = missing.length === 1;
	const problem = `${listed(missing)} ${one ? "is" : "are"} not on this computer. ${listed(sources)} sources need ${one ? "it" : "them"}.`;
	const installer = (TOOL_INSTALLERS[deps.platform] ?? []).find(
		(entry) => deps.which(entry.program) !== null,
	);
	const install: ToolsInstall = installer
		? { kind: "command", command: installer.command(missing) }
		: { kind: "manual", url: DOWNLOADS[missing[0] as string] as string };
	return { step: failed("tools", problem, "install-tools"), install };
}

export function readinessOf(
	path: string,
	steps: ReadinessStep[],
	topLevel: string | null,
	tools: { step: ReadinessStep; install: ToolsInstall | null },
): ProjectReadiness {
	return {
		path,
		ready: steps.every((step) => step.status === "ok"),
		topLevel,
		needsIdentity: steps.some(
			(step) => step.id === "identity" && step.status === "failed",
		),
		steps: [...steps, tools.step],
		toolsInstall: tools.install,
	};
}

export function setUpBlocker(
	readiness: ProjectReadiness,
): ReadinessStep | undefined {
	return readiness.steps.find(
		(step) =>
			step.status === "failed" &&
			step.fix !== "set-up-git" &&
			step.id !== "tools",
	);
}
