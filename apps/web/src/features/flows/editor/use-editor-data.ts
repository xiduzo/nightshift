import { type FlowPlace, policyFromSettings } from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { connectionQueries } from "@/features/agents";
import { useHasFolder } from "@/features/projects";
import { runQueries } from "@/features/runs/flows-port";
import { settingsQueries } from "@/features/settings";
import { useCommandTools } from "./inspector";
import { useProjectFlows } from "./project";

export function useEditorData(projectId: string, name: string) {
	const projectFlows = useProjectFlows(projectId, name);
	const settings = useQuery(settingsQueries.get());
	const daemonConnections = useQuery(connectionQueries.list());
	const nodeDefaults = settings.data?.values;
	const policyDefaults = useMemo(
		() => nodeDefaults && policyFromSettings(nodeDefaults),
		[nodeDefaults],
	);
	const connections = daemonConnections.data?.connections;
	const devices = useQuery({
		...runQueries.devices(projectId),
		meta: { quietErrors: true },
	});
	const deviceNames = useMemo(
		() =>
			new Map(
				(devices.data ?? []).map((device) => [device.deviceId, device.name]),
			),
		[devices.data],
	);
	const cliTools = useCommandTools().refs;
	const folder = useHasFolder(projectId);
	const place = useMemo(
		(): FlowPlace => ({
			flows: projectFlows.flows,
			name,
			devices: devices.data,
			connections: connections?.map((connection) => connection.name),
			cliTools,
			folder,
		}),
		[projectFlows.flows, name, devices.data, connections, cliTools, folder],
	);
	return {
		folder,
		deviceNames,
		projectFlows,
		nodeDefaults,
		policyDefaults,
		connections,
		place,
	};
}
