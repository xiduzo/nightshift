import type { Flow, FlowNode } from "../../flow";
import { folderKit, isKitName } from "../../kits";
import { calledFlowNames } from "../../nodes";
import { walkCalledFlows } from "../../secrets";
import type { ProjectFlowMap } from "../../validate";
import { nodeReads } from "../names";
import { callPattern, commandsOf, withoutComment } from "./cli-programs";

export const BRANCH_RUN_FIELDS = ["branch", "base_branch", "base_ref"] as const;
type BranchField = (typeof BRANCH_RUN_FIELDS)[number];

export type FolderNeed =
	| { kind: "kit"; kit: string; label: string }
	| { kind: "flow"; flow: string }
	| { kind: "git" }
	| { kind: "branch"; field: BranchField };

export type NodeFolderNeed = { nodeId: string; need: FolderNeed };

export function folderNeeds(
	flow: Flow,
	options: { flows?: ProjectFlowMap; name?: string } = {},
): NodeFolderNeed[] {
	const found: NodeFolderNeed[] = [];
	const seen = new Set<string>();
	const add = (nodeId: string, need: FolderNeed) => {
		const key = `${nodeId}\u0000${JSON.stringify(need)}`;
		if (seen.has(key)) return;
		seen.add(key);
		found.push({ nodeId, need });
	};
	walkCalledFlows(flow, options, (node, _known, trail) => {
		const holder = trail.at(-1)?.flow;
		if (holder !== undefined && isKitName(holder)) return;
		const needs = nodeNeeds(node);
		const [first] = trail;
		if (first === undefined) {
			for (const need of needs) add(node.id, need);
		} else if (needs.length > 0) {
			add(first.node.id, { kind: "flow", flow: first.flow });
		}
	});
	return found;
}

function nodeNeeds(node: FlowNode): FolderNeed[] {
	const needs: FolderNeed[] = [];
	if (node.type === "call") {
		for (const name of calledFlowNames(node)) {
			const kit = folderKit(name);
			if (kit) needs.push({ kind: "kit", kit: kit.name, label: kit.label });
		}
	}
	if (commandsOf(node).some(runsGitHere)) needs.push({ kind: "git" });
	for (const { name, path } of nodeReads(node)) {
		const field = BRANCH_RUN_FIELDS.find((candidate) => candidate === path[0]);
		if (name === "run" && field !== undefined) {
			needs.push({ kind: "branch", field });
		}
	}
	return needs;
}

const GIT_ANYWHERE = new Set([
	"clone",
	"init",
	"ls-remote",
	"config",
	"help",
	"version",
]);

const GIT_VALUE_OPTIONS = new Set([
	"-C",
	"-c",
	"--git-dir",
	"--work-tree",
	"--namespace",
	"--exec-path",
	"--config-env",
]);

const GIT_ELSEWHERE = ["-C", "--git-dir", "--work-tree"];

function gitCalls(line: string): string[][] {
	const call = new RegExp(
		String.raw`${callPattern("git").source}([^;&|)\x60]*)`,
		"g",
	);
	return [...line.matchAll(call)].map((match) =>
		(match[1] ?? "").trim().split(/\s+/).filter(Boolean),
	);
}

type GitTarget =
	| { elsewhere: true }
	| { elsewhere: false; subcommand: string | null };

function gitTarget(args: readonly string[]): GitTarget {
	for (let i = 0; i < args.length; i++) {
		const word = args[i] ?? "";
		if (GIT_ELSEWHERE.some((o) => word === o || word.startsWith(`${o}=`)))
			return { elsewhere: true };
		if (GIT_VALUE_OPTIONS.has(word)) {
			i++;
			continue;
		}
		if (!word.startsWith("-")) return { elsewhere: false, subcommand: word };
	}
	return { elsewhere: false, subcommand: null };
}

export function runsGitHere(command: string): boolean {
	const lines = command.split("\n").map(withoutComment);
	const moves = [callPattern("cd"), callPattern("pushd")];
	if (lines.some((line) => moves.some((move) => move.test(line)))) return false;
	const here = lines
		.flatMap(gitCalls)
		.map(gitTarget)
		.flatMap((target) =>
			target.elsewhere || target.subcommand === null ? [] : [target.subcommand],
		);
	if (
		here.some((subcommand) => subcommand === "clone" || subcommand === "init")
	)
		return false;
	return here.some((subcommand) => !GIT_ANYWHERE.has(subcommand));
}
