import type { Access } from "../../access";
import {
	type DrizzleRunViewsDeps,
	drizzleRunViews,
} from "./adapters/out/drizzle-run-views";
import { listProjectRuns } from "./application/list-project-runs";
import { listRuns } from "./application/list-runs";
import type { PrivatePaths, RunViews } from "./application/ports";
import { readRun } from "./application/read-run";
import { readStep } from "./application/read-step";
import { readStepTranscript } from "./application/read-step-transcript";
import { watchRun } from "./application/watch-run";

export type ViewsDeps = DrizzleRunViewsDeps & {
	pathsFor: PrivatePaths["for"];
	access: Pick<Access, "openRun" | "openSpace">;
};

export type RunHere = NonNullable<Awaited<ReturnType<RunViews["runHere"]>>>;

export type Views = {
	reads: RunViews;
	listRuns: ReturnType<typeof listRuns>;
	listProjectRuns: ReturnType<typeof listProjectRuns>;
	readRun: ReturnType<typeof readRun>;
	readStep: ReturnType<typeof readStep>;
	readStepTranscript: ReturnType<typeof readStepTranscript>;
	watchRun: ReturnType<typeof watchRun>;
	readRunHere: (request: { runId: string }) => ReturnType<RunViews["runHere"]>;
	readRunTrace: (request: {
		runId: string;
		stepId?: string;
	}) => ReturnType<RunViews["trace"]>;
};

export function wireViews(deps: ViewsDeps): Views {
	const { pathsFor, access, ...stands } = deps;
	const views = drizzleRunViews(stands);
	const paths: PrivatePaths = { for: pathsFor };
	const { openRun, openSpace } = access;
	return {
		reads: views,
		listRuns: listRuns({ views, paths, openSpace }),
		listProjectRuns: listProjectRuns({ views, openSpace }),
		readRun: readRun({ views, paths, openRun }),
		readStep: readStep({ views, openRun }),
		readStepTranscript: readStepTranscript({ views, openRun }),
		watchRun: watchRun({ views, openRun }),
		readRunHere: ({ runId }) => views.runHere(runId),
		readRunTrace: ({ runId, stepId }) => views.trace(runId, stepId),
	};
}
