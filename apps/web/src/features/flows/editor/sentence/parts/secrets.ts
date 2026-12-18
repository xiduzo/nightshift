import { useQuery } from "@tanstack/react-query";
import { connectionQueries, projectSecretQueries } from "@/features/agents";

export function useSecretNames(projectId: string) {
	const secrets = useQuery({
		...connectionQueries.list(),
		meta: { quietErrors: true },
	}).data?.secrets;
	const projectSecrets = useQuery({
		...projectSecretQueries.list(projectId),
		select: (list) => list.secrets.map((secret) => secret.name),
		meta: { quietErrors: true },
	}).data;
	return { secrets, projectSecrets };
}
