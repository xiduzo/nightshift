import {
	AGENT_ENTRIES,
	type AgentEntryId,
	type BuiltinAgentId,
	type BuiltinStatus,
} from "@nightshift/flows";
import { Button } from "@nightshift/ui/components/button";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { SparklesIcon } from "lucide-react";
import type { ComponentProps, ReactElement } from "react";
import { builtinSettingsSearch } from "./answers";
import { builtinQueries } from "./queries";

export function useBuiltinAgent(id: BuiltinAgentId): BuiltinStatus | undefined {
	const agents = useQuery(builtinQueries.agents());
	return agents.data?.find((agent) => agent.id === id);
}

type ButtonProps = ComponentProps<typeof Button>;

export function AgentButton({
	entry,
	field,
	link,
	picked = false,
	variant = "outline",
	size = "sm",
	...props
}: Omit<ButtonProps, "children" | "render" | "nativeButton"> & {
	entry: AgentEntryId;
	field?: string;
	link?: ReactElement;
	picked?: boolean;
}) {
	const { agent, label: words } = AGENT_ENTRIES[entry];
	const status = useBuiltinAgent(agent);
	const label = field ? `${words} ${field}` : words;
	const content = (
		<>
			<SparklesIcon data-icon="inline-start" />
			{label}
		</>
	);

	if (status?.problem && !props.disabled && !picked) {
		const { className, id } = props;
		return (
			<Tooltip>
				<TooltipTrigger
					render={
						<Button
							variant={variant}
							size={size}
							id={id}
							className={className}
							nativeButton={false}
							render={
								<Link to="/settings" search={builtinSettingsSearch(agent)} />
							}
						/>
					}
				>
					{content}
				</TooltipTrigger>
				<TooltipContent className="max-w-72">
					{status.problem} Open Settings to fix it.
				</TooltipContent>
			</Tooltip>
		);
	}

	return (
		<Button
			variant={variant}
			size={size}
			{...props}
			{...(link ? { nativeButton: false, render: link } : {})}
		>
			{content}
		</Button>
	);
}
