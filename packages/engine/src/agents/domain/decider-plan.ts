import {
	canMakeValue,
	type DeciderName,
	isAgentProfile,
	type ModelProfile,
	type Profile,
} from "@nightshift/flows";

export type OllamaInstall =
	| { kind: "brew"; command: string }
	| { kind: "download"; url: string };

export const BREW_INSTALL = "brew install ollama";

export const DOWNLOAD_PAGE: Readonly<Record<string, string>> = {
	darwin: "https://ollama.com/download/mac",
	linux: "https://ollama.com/download/linux",
};

export const TYPESAFE_KEY_PAGE = "https://typesafe.ai";

export const LOCAL_PROFILE = "local";
export const TYPESAFE_PROFILE = "jev";

export const MAX_KEY = 1_000;

export const QUIET_ASKS = 10;

export type OllamaPlanFacts = {
	container: boolean;
	platform: string;
	from: string;
	installed: boolean;
	answers: boolean;
	hasBrew: boolean;
};

export function ollamaInstallOf(facts: OllamaPlanFacts): OllamaInstall | null {
	if (
		facts.container ||
		facts.from !== "local" ||
		facts.installed ||
		facts.answers
	) {
		return null;
	}
	if (facts.platform === "darwin" && facts.hasBrew) {
		return { kind: "brew", command: BREW_INSTALL };
	}
	const url = DOWNLOAD_PAGE[facts.platform];
	return url ? { kind: "download", url } : null;
}

export function nextModelName(
	base: string,
	taken: (name: string) => boolean,
): string {
	if (!taken(base)) return base;
	for (let n = 2; n < 10_000; n++) {
		const name = `${base}_${n}`;
		if (!taken(name)) return name;
	}
	return `${base}_9999`;
}

export async function saveNamedModelProfile<
	T extends { id: string; name: string },
>(
	base: string,
	settings: Omit<ModelProfile, "name" | "description">,
	byName: (name: string) => (Profile & { id: string }) | null,
	save: (profile: ModelProfile, id?: string) => Promise<T>,
): Promise<T> {
	const named = byName(base);
	if (named && !isAgentProfile(named)) {
		return save(
			{
				name: named.name,
				...(named.description ? { description: named.description } : {}),
				...settings,
			},
			named.id,
		);
	}
	return save({
		name: nextModelName(base, (n) => byName(n) !== null),
		...settings,
	});
}

export function withModelAgents<
	T extends { decider?: unknown; "brief-writer"?: unknown },
>(chosen: T, profile: string, decider: DeciderName): T {
	const answer = { kind: "model" as const, profile };
	return {
		...chosen,
		...(chosen.decider ? {} : { decider: answer }),
		...(chosen["brief-writer"] || !canMakeValue(decider)
			? {}
			: { "brief-writer": answer }),
	};
}
