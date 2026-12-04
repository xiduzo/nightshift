import { messageOf } from "@nightshift/client";
import type { Flow } from "@nightshift/flows";
import {
	kitFlow,
	newElementFlow,
	newFlow,
	updateNode,
} from "@nightshift/flows";
import { useMutation } from "@tanstack/react-query";
import type { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { toast } from "sonner";
import { flowMutations } from "../queries";
import { checkFlow } from "./draft";
import type { useFlowSave } from "./saving";
import type { EditingSession } from "./session";
import type { useEditorData } from "./use-editor-data";

export function useCalledFlows({
	navigate,
	projectId,
	name,
	draft,
	place,
	nodeDefaults,
	session,
	saveFlow,
	onSaved,
	projectFlows,
}: {
	navigate: ReturnType<typeof useNavigate>;
	projectId: string;
	name: string;
	draft: Flow;
	place: ReturnType<typeof useEditorData>["place"];
	nodeDefaults: ReturnType<typeof useEditorData>["nodeDefaults"];
	session: EditingSession;
	saveFlow: ReturnType<typeof useFlowSave>["saveFlow"];
	onSaved: ReturnType<typeof useFlowSave>["onSaved"];
	projectFlows: ReturnType<typeof useEditorData>["projectFlows"];
}) {
	const openFlow = useCallback(
		(flowName: string) =>
			void navigate({
				to: "/projects/$projectId/flows/$name",
				params: { projectId, name: flowName },
			}),
		[navigate, projectId],
	);

	const createCalled = useMutation(flowMutations.save());
	const createCalledFlow = async (
		nodeId: string,
		calledName: string,
		copy?: { kit: string; flow: Flow },
	) => {
		const node = draft.nodes.find((candidate) => candidate.id === nodeId);
		if (node?.type !== "call") return;
		try {
			await createCalled.mutateAsync({
				projectId,
				name: calledName,
				flow: copy
					? copy.flow
					: node.each
						? newElementFlow(node.each.as, nodeDefaults)
						: newFlow(nodeDefaults),
			});
		} catch (error) {
			toast.error(
				`Could not ${copy ? `copy ${copy.kit}` : `create ${calledName}`}: ${messageOf(error)}`,
			);
			return;
		}
		const next = updateNode(draft, nodeId, (current) =>
			current.type === "call" ? { ...current, flow: calledName } : current,
		);
		session.edit(next);
		if (!checkFlow(next, place).savable) {
			toast.info(
				`Created ${calledName}. Fix and save this flow, then open ${calledName} from the node.`,
			);
			return;
		}
		try {
			const issues = await saveFlow.mutateAsync({
				projectId,
				name,
				flow: next,
			});
			onSaved(next, issues);
		} catch {
			return;
		}
		toast.success(
			copy
				? `Copied ${copy.kit} into this project as ${calledName}, and saved ${name}.`
				: `Created ${calledName} and saved ${name}.`,
		);
		openFlow(calledName);
	};

	const flowsSupport = {
		flowName: name,
		flows: projectFlows.flows,
		onOpen: openFlow,
		onCreate: (nodeId: string, calledName: string) =>
			void createCalledFlow(nodeId, calledName),
		onCopyKit: (nodeId: string, kit: string, copyName: string) => {
			const flow = kitFlow(kit);
			if (flow) void createCalledFlow(nodeId, copyName, { kit, flow });
		},
		creating: createCalled.isPending || saveFlow.isPending,
	};
	return { openFlow, flowsSupport };
}
