import buildTask from "./flows/build-task.json";
import draftSlides from "./flows/draft-slides.json";
import editFile from "./flows/edit-file.json";
import implementAndCheck from "./flows/implement-and-check.json";
import perFile from "./flows/per-file.json";
import planAndBuild from "./flows/plan-and-build.json";
import reviewLearnings from "./flows/review-learnings.json";
import scoutAndPick from "./flows/scout-and-pick.json";
import watchLogs from "./flows/watch-logs.json";

export type Starter = { name: string; source: unknown; partOf?: string };

const STARTERS: readonly Starter[] = [
	{ name: "implement-and-check", source: implementAndCheck },
	{ name: "build-task", source: buildTask, partOf: "plan-and-build" },
	{ name: "plan-and-build", source: planAndBuild },
	{ name: "edit-file", source: editFile, partOf: "per-file" },
	{ name: "review-learnings", source: reviewLearnings },
	{ name: "per-file", source: perFile },
	{ name: "watch-logs", source: watchLogs },
	{ name: "scout-and-pick", source: scoutAndPick },
	{ name: "draft-slides", source: draftSlides },
];

export function starterList(): readonly Starter[] {
	return STARTERS;
}
