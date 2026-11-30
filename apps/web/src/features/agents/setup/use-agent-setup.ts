import { useChanged } from "@nightshift/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { projectQueries } from "@/features/projects";
import {
	type AgentSetupJob,
	type AgentSetupStatus,
	type AgentSetupView,
	type DeciderSetupJob,
	type DeciderSetupStatus,
	type HarnessRowName,
	orpc,
} from "@/shared/api";
import { toastFailure } from "@/shared/failure";
import {
	agentSetupMutations,
	agentSetupQueries,
	deciderSetupQueries,
	profileQueries,
} from "../queries";
import { allAnswer } from "./check-state";
import { justChosen, readyText } from "./decider-state";
import { type PathDone, pathDone } from "./setup-path";
import { ANSWERS_FOR, justReady, setupRuns } from "./setup-state";
import { useAgentChecks } from "./use-agent-checks";

export function useAgentSetupStatus() {
	return useQuery({
		...agentSetupQueries.status(),
		meta: { quietErrors: true },
	});
}

export function useAgentSetupActions() {
	const queryClient = useQueryClient();
	const put = (view: AgentSetupView) =>
		queryClient.setQueryData(
			agentSetupQueries.status().queryKey,
			(old: AgentSetupStatus | undefined) =>
				old && {
					...old,
					agents: old.agents.map((agent) =>
						agent.harness === view.harness ? view : agent,
					),
				},
		);
	return {
		install: useMutation(agentSetupMutations.install({ onSuccess: put })),
		signIn: useMutation(agentSetupMutations.signIn({ onSuccess: put })),
		sendCode: useMutation(agentSetupMutations.sendCode({ onSuccess: put })),
		cancel: useMutation(
			agentSetupMutations.cancel({
				onSuccess: put,
				onError: toastFailure("Not stopped"),
			}),
		),
	};
}

type ReadyJob = Extract<AgentSetupJob, { state: "ready" }>;

export function useSetupEnd(
	status: AgentSetupStatus | undefined,
	onReady: (ready: ReadyJob) => void,
) {
	const changed = useChanged({ orpc });
	const seen = useRef(new Map<HarnessRowName, AgentSetupJob>());
	useEffect(() => {
		for (const agent of status?.agents ?? []) {
			const before = seen.current.get(agent.harness);
			seen.current.set(agent.harness, agent.job);
			if (!before || !setupRuns(before) || setupRuns(agent.job)) continue;
			changed("device", "programs");
			const ready = justReady(before, agent.job);
			if (!ready) continue;
			toast.success(`${agent.label} is ready`, {
				description: `The profile ${ready.profileName} uses it. ${ANSWERS_FOR}`,
			});
			onReady(ready);
		}
	}, [status, changed, onReady]);
}

export function useDeciderSetupStatus() {
	return useQuery({
		...deciderSetupQueries.status(),
		meta: { quietErrors: true },
	});
}

export function useDeciderChosen() {
	const changed = useChanged({ orpc });
	return useCallback(
		(decider: string) => {
			toast.success("The decider is ready", {
				description: readyText(decider),
			});
			changed("device", "ollama");
		},
		[changed],
	);
}

export function useDeciderEnd(
	status: DeciderSetupStatus | undefined,
	onChosen: (decider: string) => void,
) {
	const seen = useRef<DeciderSetupJob | undefined>(undefined);
	useEffect(() => {
		if (!status) return;
		const before = seen.current;
		seen.current = status.job;
		const ready = justChosen(before, status.job);
		if (ready) onChosen(ready.decider);
	}, [status, onChosen]);
}

export function useSetupDone(enabled = true): PathDone {
	const profiles = useQuery({
		...profileQueries.agents(),
		meta: { quietErrors: true },
	});
	const decider = useDeciderSetupStatus();
	const projects = useQuery({
		...projectQueries.list(),
		meta: { quietErrors: true },
	});
	const { summary } = useAgentChecks(enabled);
	return pathDone({
		profiles: profiles.data?.length ?? 0,
		decider: decider.data,
		checked: allAnswer(summary),
		projects: projects.data?.length,
	});
}
