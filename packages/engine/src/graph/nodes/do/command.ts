import {
	type CommandNode,
	dataExitFor,
	exitFor,
	isChosenExit,
	type JsonValue,
	renderCommand,
} from "@nightshift/flows";

import { runCommand } from "../../../device";
import type { StepOutputs } from "../../../log";
import {
	endedAtReason,
	type NodeAction,
	type NodeKind,
	PLAIN_KIND,
	type StepContext,
} from "../../context";
import { outputVerdict, parseCommandJson } from "../../data";

import {
	type BodyResult,
	RESUME_RULES,
	runStep,
	type StepHandle,
} from "../../step";

export function commandNode(node: CommandNode, ctx: StepContext): NodeAction {
	return (state, config) =>
		runStep(ctx, node, state, config, {
			rules: COMMAND.resumeRules(node),
			body: (step) => runShell(ctx, node, step),
		});
}

export const COMMAND: NodeKind<CommandNode> = {
	...PLAIN_KIND,
	type: "command",
	make: commandNode,
	works: () => "worktree",
	aux: () => [{ kind: "wait" }],
	resumeRules: () => RESUME_RULES.fresh,
	endSentence: (node, outcome) =>
		isChosenExit(node, outcome) ? null : endedAtReason(node, outcome),
	logsCommandOutput: () => true,
};

const DUE_AT_ENV = "NS_DUE_AT";

const NOT_JSON_REASON = "The command's output is not valid JSON.";
const NOT_JSON_DATA_REASON = "The data the command wrote is not valid JSON.";

async function runShell(
	ctx: StepContext,
	node: CommandNode,
	step: StepHandle,
): Promise<BodyResult> {
	const { stepId, visit, signal } = step;
	const end = (
		outcome: string,
		outputs: StepOutputs,
		error: string | null,
	): BodyResult => ({ kind: "end", outcome, outputs, error });
	const { command, env } = renderCommand(node.command, step.tctx);
	step.record(null, { type: "command-start", command });
	const json = node.stdout === "json";
	let stdout = "";
	const result = await runCommand(step.device, {
		command,
		cwd: step.worktree,
		env: { [DUE_AT_ENV]: step.tctx.run.due_at, ...env },
		...(node.secrets && node.secrets.length > 0
			? { secrets: node.secrets }
			: {}),
		outputFile: true,
		knowledge: { projectId: ctx.run.projectId },
		artifacts: { runId: ctx.run.id, stepId },
		logPath: ctx.log.files(ctx.run.id).commandLog(stepId),
		signal,
		onOutput: (stream, text) => {
			if (json && stream === "stdout") stdout += text;
			step.record(null, { type: "command-output", stream, text });
		},
	});
	if (result.refused !== null) {
		return end("error", { visit }, result.refused);
	}
	step.record(null, { type: "command-exit", exitCode: result.exitCode });

	const outputs: StepOutputs = { visit, log_tail: result.logTail };
	if (result.exitCode !== null) outputs.exit_code = result.exitCode;
	if (signal.aborted) return { kind: "aborted", outputs };
	const endOn = (code: number | null, reason: string | null) => {
		const exit = exitFor(node, code);
		if (!exit) {
			return end(
				"error",
				outputs,
				reason ??
					(code === null
						? "The command did not exit normally, and the node has no exit for other codes."
						: `The command exited with code ${code}, and the node has no exit for it.`),
			);
		}
		return end(exit.name, outputs, reason);
	};
	if (result.spawnError) {
		const reason = `The command could not start: ${result.spawnError}`;
		if (node.exits === undefined) return end("error", outputs, reason);
		return endOn(null, reason);
	}
	const code = result.exitCode;
	const written = result.output?.trim() ?? "";
	if (written !== "") {
		try {
			outputs.data = JSON.parse(written) as JsonValue;
		} catch {
			return endOn(null, NOT_JSON_DATA_REASON);
		}
	} else if (json && code === 0) {
		try {
			outputs.data = parseCommandJson(stdout, "The command");
		} catch {
			return endOn(null, NOT_JSON_REASON);
		}
	}
	if (outputs.data !== undefined) {
		const verdict = outputVerdict(node, outputs.data);
		if (verdict.kind === "broken") {
			return end(verdict.outcome, outputs, verdict.message);
		}
		if (verdict.kind === "warning") await step.warn("shape", verdict.message);
	}
	const chosen = dataExitFor(node, outputs.data);
	return chosen ? end(chosen.name, outputs, null) : endOn(code, null);
}
