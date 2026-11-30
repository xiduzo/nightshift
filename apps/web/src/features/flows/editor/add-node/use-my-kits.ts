import { messageOf } from "@nightshift/client";
import {
	type Flow,
	type ProjectFlowMap,
	suffixedName,
} from "@nightshift/flows";
import {
	useMutation,
	useQueries,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { projectQueries } from "@/features/projects";
import { flowMutations, flowQueries } from "../../queries";
import { myKitEntries, type OtherProject } from "./my-kits";

const STALE_MS = 30_000;

export function useMyKits({
	projectId,
	flowName,
	flows,
	draft,
	open,
	canCopy,
}: {
	projectId: string;
	flowName: string;
	flows: ProjectFlowMap | undefined;
	draft: Flow;
	open: boolean;
	canCopy: boolean;
}) {
	const queryClient = useQueryClient();
	const projects = useQuery(projectQueries.list());
	const others = canCopy
		? (projects.data ?? []).filter((project) => project.id !== projectId)
		: [];
	const maps = useQueries({
		queries: others.map((project) => ({
			...flowQueries.map(project.id),
			enabled: open,
			staleTime: STALE_MS,
			refetchOnWindowFocus: false,
			meta: { quietErrors: true },
		})),
	});
	const copy = useMutation(flowMutations.copy());

	const entries = open
		? myKitEntries({
				flowName,
				draft,
				flows,
				others: others.flatMap((project, index): OtherProject[] => {
					const theirs = maps[index]?.data;
					return theirs
						? [{ projectId: project.id, project: project.name, flows: theirs }]
						: [];
				}),
			})
		: [];

	const copyHere = async (
		flow: string,
		from: { projectId: string; project: string },
	): Promise<string | null> => {
		const taken = new Set([...Object.keys(flows ?? {}), flowName]);
		const as = suffixedName(flow, taken);
		try {
			const saved = await copy.mutateAsync({
				projectId: from.projectId,
				name: flow,
				toProjectId: projectId,
				as,
			});
			await queryClient.invalidateQueries({
				queryKey: flowQueries.map(projectId).queryKey,
			});
			const copied = `Copied ${flow} from ${from.project}${saved.name === flow ? "" : ` as ${saved.name}`}.`;
			const errors = saved.issues.filter(
				(issue) => issue.severity === "error",
			).length;
			if (errors > 0) {
				toast.warning(
					`${copied} Fix its ${errors} ${errors === 1 ? "error" : "errors"} before you run it.`,
				);
			} else {
				toast.success(copied);
			}
			return saved.name;
		} catch (error) {
			toast.error(
				`Could not copy ${flow} from ${from.project}: ${messageOf(error)}`,
			);
			return null;
		}
	};

	return { entries, copyHere };
}
