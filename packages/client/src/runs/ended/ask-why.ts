import { endedEarly } from "@nightshift/engine/run-status";

import { hasFolder } from "../../projects";
import type { RunStatus } from "../types";

export type AskWhy =
	| { kind: "hidden" }
	| { kind: "disabled"; reason: string }
	| { kind: "ready"; projectId: string; flowName: string };

export function askWhy({
	status,
	flowName,
	project,
	owner,
}: {
	status: RunStatus;
	flowName: string | null;
	project: { id: string; repoPath: string | null; folder: boolean } | undefined;
	owner: boolean | undefined;
}): AskWhy {
	if (!endedEarly(status) || flowName === null || !project)
		return { kind: "hidden" };
	if (owner === false)
		return {
			kind: "disabled",
			reason: "Only the owner of this computer can ask an agent here.",
		};
	if (project.repoPath === null && hasFolder(project))
		return {
			kind: "disabled",
			reason:
				"This project is not on this computer. Open the run on a computer that has it.",
		};
	if (owner === undefined) return { kind: "hidden" };
	return { kind: "ready", projectId: project.id, flowName };
}

export function askWhyAnswer(status: RunStatus): boolean {
	return endedEarly(status);
}
