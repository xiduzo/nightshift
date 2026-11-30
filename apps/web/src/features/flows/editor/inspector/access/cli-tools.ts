import {
	type CliToolRef,
	type FlowNode,
	programsWithoutLogin,
} from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { cliToolQueries } from "@/features/agents";
import type { CliTool } from "@/shared/api";

import { programWithoutLoginMessage } from "../../draft";

export type DaemonCliTool = CliTool;

export function useCommandTools(): {
	refs: CliToolRef[] | undefined;
	forCommands: DaemonCliTool[] | undefined;
} {
	const { data } = useQuery({
		...cliToolQueries.list(),
		staleTime: 30_000,
		meta: { quietErrors: true },
	});
	return useMemo(
		() => ({
			refs: data?.map((tool) => ({
				name: tool.name,
				program: tool.program,
				signsIn: tool.login !== null,
			})),
			forCommands: data?.filter((tool) => tool.login !== null),
		}),
		[data],
	);
}

export function useCommandToolField(node: FlowNode): {
	tools: DaemonCliTool[] | undefined;
	error: string | null;
} {
	const { refs, forCommands } = useCommandTools();
	const found = refs ? programsWithoutLogin(node, refs) : [];
	return {
		tools: forCommands,
		error:
			found.length > 0
				? found
						.map(({ program, tools }) =>
							programWithoutLoginMessage(program, tools),
						)
						.join(" ")
				: null,
	};
}

export function missingCliToolMessage(name: string): string {
	return `There is no CLI tool named ${name}. The run does not start. Add it under Settings → Tools, or remove it here.`;
}
