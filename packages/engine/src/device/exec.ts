import { delimiter } from "node:path";

import { spawnCommand } from "./command";
import { ARTIFACTS_ENV, type KeptFiles, openKeptFiles } from "./kept-files";
import type { DeviceConnections, LocalDeviceDeps } from "./local-deps";
import { PAGE_READER_NAMES } from "./scrubbed";
import { stepMark } from "./step-mark";
import { stepSecrets } from "./step-secrets";
import type { ToolLaunchers } from "./tool-launchers";
import type { ExecEvent, ExecInput } from "./types";

function namesTool(command: string, tool: string): boolean {
	const name = tool.replace(/[.*+?^${}()|[\]\\]/g, (char) => `\\${char}`);
	return new RegExp(`(^|[^\\w.-])${name}($|[^\\w.-])`).test(command);
}

export function localExec(
	deps: LocalDeviceDeps,
	connections: DeviceConnections,
) {
	return exec;

	async function* exec(input: ExecInput): AsyncGenerator<ExecEvent> {
		const {
			secrets: named = [],
			knowledge,
			run,
			artifacts,
			...command
		} = input;
		const secrets = stepSecrets(connections, run);
		const scrub = [
			...PAGE_READER_NAMES,
			...(deps.toolLaunchers?.guarded() ?? []).filter(
				(name) => !named.includes(name),
			),
		];
		const found = await secrets.env(named, "The command");
		if (!found.ok) {
			yield { type: "refused", message: found.message };
			return;
		}
		const known =
			knowledge && deps.knowledge
				? await deps.knowledge.forCommand(knowledge.projectId, {
						secret: secrets.one,
					})
				: null;
		let tools: Awaited<ReturnType<ToolLaunchers["forCommand"]>> | null = null;
		let kept: KeptFiles | null = null;
		let unmark = () => {};
		try {
			tools = (await deps.toolLaunchers?.forCommand(secrets.use)) ?? null;
			kept =
				artifacts && deps.artifacts
					? openKeptFiles(deps.artifacts, artifacts)
					: null;
			const leftOut = (tools?.leftOut ?? []).filter(({ tool }) =>
				namesTool(command.command, tool),
			);
			const env: Record<string, string> = {
				...known?.env,
				...command.env,
				...tools?.env,
				...found.env,
				...(kept ? { [ARTIFACTS_ENV]: kept.path } : {}),
				...stepMark(artifacts),
			};
			if (tools?.toolsPath) {
				env.PATH = [tools.toolsPath, command.env?.PATH ?? process.env.PATH]
					.filter(Boolean)
					.join(delimiter);
			}
			secrets.add(tools?.values);
			const events = spawnCommand({ ...command, env, pid: true }, scrub);
			for await (const event of secrets.hideExec(events)) {
				if (event.type === "started") {
					if (artifacts)
						unmark = deps.stepMarks.mark(event.pid, artifacts.stepId);
					if (!command.pid) continue;
				}
				if (event.type === "exit" && event.exitCode !== 0) {
					for (const { message } of leftOut) {
						const text = secrets.hideText(`${message}\n`);
						yield { type: "output", stream: "stderr", text };
					}
				}
				if (event.type === "exit" && kept) {
					for (const problem of await kept.keep()) {
						const text = secrets.hideText(`${problem}\n`);
						yield { type: "output", stream: "stderr", text };
					}
				}
				yield event;
			}
		} finally {
			unmark();
			await tools?.cleanup();
			kept?.remove();
			await known?.done();
		}
	}
}
