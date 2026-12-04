import type { Flow, FlowNode } from "../../flow";
import { folderKit, isKitName } from "../../kits";
import { calledFlowNames } from "../../nodes";
import { calledFlow, type ProjectFlowMap } from "../../validate";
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
	const reachesNeed = needReach(options.flows ?? {}, options.name);
	for (const node of flow.nodes) {
		for (const need of nodeNeeds(node)) add(node.id, need);
		if (node.type !== "call") continue;
		for (const called of calledFlowNames(node)) {
			if (reachesNeed(called)) add(node.id, { kind: "flow", flow: called });
		}
	}
	return found;
}

function needReach(
	flows: ProjectFlowMap,
	root: string | undefined,
): (start: string) => boolean {
	const reached = new Map<string, boolean>();
	const holdsNeed = (name: string, flow: Flow): boolean =>
		!isKitName(name) && hasNodeNeeds(flow);
	const search = (start: string): boolean => {
		const queued = new Set([start]);
		const queue = [start];
		for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
			const called = calledFlow(name, flows);
			if (called === undefined) continue;
			if (holdsNeed(name, called)) return true;
			for (const node of called.nodes) {
				if (node.type !== "call") continue;
				for (const next of calledFlowNames(node)) {
					if (next === root || queued.has(next)) continue;
					queued.add(next);
					queue.push(next);
				}
			}
		}
		return false;
	};
	return (start) => {
		if (start === root) return false;
		let known = reached.get(start);
		if (known === undefined) {
			known = search(start);
			reached.set(start, known);
		}
		return known;
	};
}

const needsOfFlow = new WeakMap<Flow, boolean>();

function hasNodeNeeds(flow: Flow): boolean {
	let known = needsOfFlow.get(flow);
	if (known === undefined) {
		known = flow.nodes.some((node) => nodeNeeds(node).length > 0);
		needsOfFlow.set(flow, known);
	}
	return known;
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
