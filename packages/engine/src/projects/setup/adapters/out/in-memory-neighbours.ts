import type { GitInstall } from "../../../../git";
import type { GitInstaller, Programs } from "../../application/ports";
import { inMemoryProjectFolders } from "./in-memory-project-folders";

export function inMemoryPrograms(
	found: readonly string[] = ["jq", "curl"],
	platform = "linux",
) {
	return {
		platform,
		which: (name: string) => (found.includes(name) ? `/usr/bin/${name}` : null),
	} satisfies Programs;
}

export function inMemoryGitInstaller(answer: GitInstall = { kind: "started" }) {
	const twin = {
		asked: 0,
		async install() {
			twin.asked += 1;
			return answer;
		},
	};
	return twin satisfies GitInstaller;
}

export function inMemorySetupPorts() {
	return {
		folders: inMemoryProjectFolders(),
		programs: inMemoryPrograms(),
		installer: inMemoryGitInstaller(),
	};
}
