import { harnessFacts } from "@nightshift/agents/harness-facts";
import type { Database } from "@nightshift/db";
import { isCustomHarness } from "@nightshift/flows";
import type { Access } from "./access";
import type { RunBus, RunHistory, RunLog } from "./log";
import type { Peers } from "./peers";
import { wireViews } from "./runs";

export function wireEngineViews(deps: {
	db: Database;
	log: RunLog;
	bus: RunBus;
	device: { id: string };
	peers: Pick<Peers, "pathsFor" | "runs">;
	history: Pick<RunHistory, "ownTranscript">;
	access: Pick<Access, "openRun" | "openSpace">;
	signal: AbortSignal;
	memberName: (spaceId: string, personId: string) => Promise<string | null>;
}) {
	const { peers, signal } = deps;
	const stands: Omit<Parameters<typeof wireViews>[0], "access"> = {
		db: deps.db,
		log: deps.log,
		bus: deps.bus,
		deviceId: deps.device.id,
		harnessOf: (name) =>
			isCustomHarness(name) ? undefined : harnessFacts(name),
		walkers: peers.runs.walkers,
		pendingCommands: peers.runs.pendingCommands,
		stepEntries: peers.runs.stepEntries,
		ownEntries: deps.history.ownTranscript,
		memberName: deps.memberName,
		pathsFor: peers.pathsFor,
	};
	const cases = wireViews({ ...stands, access: deps.access });
	const untilDisposed = <T extends { signal: AbortSignal }>(request: T): T => ({
		...request,
		signal: AbortSignal.any([request.signal, signal]),
	});

	return {
		reads: cases.reads,
		cases,
		forSpace: { views: cases },
		runs: {
			list: cases.listRuns,
			get: cases.readRun,
			step: cases.readStep,
			stepTranscript: (
				actor: Parameters<typeof cases.readStepTranscript>[0],
				request: Parameters<typeof cases.readStepTranscript>[1],
			) => cases.readStepTranscript(actor, untilDisposed(request)),
			watch: (
				actor: Parameters<typeof cases.watchRun>[0],
				request: Parameters<typeof cases.watchRun>[1],
			) => cases.watchRun(actor, untilDisposed(request)),
		},
	};
}
