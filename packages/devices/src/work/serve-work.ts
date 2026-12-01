import { type Device, noRunFolders } from "@nightshift/engine";
import { Refusal, wordsFor } from "@nightshift/refusal";
import { codeOfRefusal, type WorkReply, type WorkRequest } from "../contract";

const NOT_A_RUN_CALL = "This device moves its secrets only for its owner.";

const NO_SNAPSHOTS = "This device does not tell what a step changed.";

export async function* serveWork(
	device: Device,
	request: WorkRequest,
	signal: AbortSignal,
): AsyncGenerator<WorkReply> {
	const { call } = request;
	const run =
		request.runId === null
			? {}
			: {
					run: {
						spaceId: request.spaceId,
						projectId: request.projectId,
						runId: request.runId,
					},
				};
	const result = (value: unknown): WorkReply => ({ kind: "result", value });
	try {
		switch (call.kind) {
			case "capabilities":
				yield result(await device.capabilities(call.query));
				return;
			case "worktree":
				yield result(await device.worktree(call.run));
				return;
			case "restoreWorktree":
				yield result(
					await device.restoreWorktree({ run: call.run, cwd: call.cwd }),
				);
				return;
			case "runFolder":
				if (!device.runFolder) {
					throw new Refusal("conflict", noRunFolders(device.name));
				}
				yield result(await device.runFolder(call.run));
				return;
			case "itemBranch":
				yield result(
					await device.itemBranch({
						cwd: call.cwd,
						name: call.name,
						base: call.base,
						fallback: call.fallback,
					}),
				);
				return;
			case "handOff":
				yield result(
					await device.handOff({ cwd: call.cwd, runBranch: call.runBranch }),
				);
				return;
			case "receiveHandOff":
				yield result(
					await device.receiveHandOff({
						run: call.run,
						branch: call.branch,
						commit: call.commit,
					}),
				);
				return;
			case "snapshotWorktree":
				if (!device.snapshotWorktree)
					throw new Refusal("conflict", NO_SNAPSHOTS);
				yield result(await device.snapshotWorktree({ cwd: call.cwd, signal }));
				return;
			case "worktreeChanges":
				if (!device.worktreeChanges)
					throw new Refusal("conflict", NO_SNAPSHOTS);
				yield result(
					await device.worktreeChanges({
						cwd: call.cwd,
						from: call.from,
						signal,
					}),
				);
				return;
			case "session": {
				const { run: _, ...input } = call.input;
				for await (const item of device.session({ ...input, ...run, signal })) {
					yield { kind: "item", item };
				}
				return;
			}
			case "exec": {
				const { run: _, ...input } = call.input;
				for await (const item of device.exec({ ...input, ...run, signal })) {
					yield { kind: "item", item };
				}
				return;
			}
			case "callTool": {
				const { run: _, ...input } = call.input;
				yield result(await device.callTool({ ...input, ...run, signal }));
				return;
			}
			case "request": {
				const { run: _, ...input } = call.input;
				yield result(await device.request({ ...input, ...run, signal }));
				return;
			}
			case "readFile":
				yield result(await device.readFile({ ...call.input, signal }));
				return;
			case "decide": {
				const { run: _, ...input } = call.input;
				yield result(
					"output" in input
						? await device.decide({ ...input, ...run, signal })
						: await device.decide({ ...input, ...run, signal }),
				);
				return;
			}
			case "secret":
				throw new Refusal("forbidden", NOT_A_RUN_CALL);
		}
	} catch (error) {
		if (!(error instanceof Refusal)) {
			console.error(
				`[work] a ${call.kind} call for ${request.spaceId} failed:`,
				error,
			);
		}
		const code = codeOfRefusal(error);
		yield {
			kind: "error",
			message: wordsFor(error),
			...(code ? { code } : {}),
		};
	}
}
