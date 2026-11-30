import type { AskWhy } from "@nightshift/client";
import { Link } from "@tanstack/react-router";
import { chatAboutRun } from "@/features/flows";
import { AgentButton } from "@/shared/agent-button";

export function ImproveFlowButton({
	runId,
	ask,
}: {
	runId: string;
	ask: AskWhy;
}) {
	if (ask.kind === "hidden") return null;
	if (ask.kind === "disabled") {
		return (
			<>
				<AgentButton entry="run.improve" disabled />
				<span className="self-center text-xs text-muted-foreground">
					{ask.reason}
				</span>
			</>
		);
	}
	return (
		<AgentButton
			entry="run.improve"
			title="Opens the flow with a chat. The Improver reads this run and proposes a change."
			link={
				<Link
					to="/projects/$projectId/flows/$name"
					params={{ projectId: ask.projectId, name: ask.flowName }}
					search={{ chat: chatAboutRun(runId) }}
				/>
			}
		/>
	);
}
