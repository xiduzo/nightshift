import { Button } from "@nightshift/ui/components/button";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import { useMutation, useQuery } from "@tanstack/react-query";
import { RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";
import { useMayChange } from "@/features/projects";
import { toastFailure } from "@/shared/failure";
import { flowMutations, flowQueries } from "../../../queries";

export type KeptFlow = { projectId: string; flowName: string };

function preview(value: unknown, max = 60): string {
	const text =
		typeof value === "string" ? value : (JSON.stringify(value) ?? "");
	const line = text.replace(/\s+/g, " ").trim();
	return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

export function KeptValue({
	kept,
	name,
	id,
}: {
	kept: KeptFlow;
	name: string;
	id: string;
}) {
	const mayChange = useMayChange();
	const values = useQuery(flowQueries.kept(kept.projectId, kept.flowName));
	const reset = useMutation(
		flowMutations.resetKept({
			onSuccess: () => {
				toast.success(`The next run starts ${name} from its initial value.`);
			},
			onError: toastFailure("Could not reset"),
		}),
	);

	if (values.isLoading) return <Skeleton className="h-6 w-full" />;
	const value = values.data?.find((one) => one.name === name);
	if (!value) {
		return (
			<p id={id} className="text-xs text-muted-foreground">
				Nothing kept yet. The next run starts from the initial value.
			</p>
		);
	}
	const full = preview(value.value, 400);
	return (
		<div id={id} className="flex items-center gap-2 text-xs">
			<span className="shrink-0 text-muted-foreground">Kept value</span>
			<code className="min-w-0 flex-1 truncate" title={full}>
				{value.value === null ? "No value" : preview(value.value)}
			</code>
			<Button
				variant="ghost"
				size="xs"
				disabled={!mayChange || reset.isPending}
				aria-label={`Reset the kept value of ${name}`}
				onClick={() =>
					reset.mutate({
						projectId: kept.projectId,
						name: kept.flowName,
						variable: name,
					})
				}
			>
				<RotateCcwIcon data-icon="inline-start" />
				Reset
			</Button>
		</div>
	);
}
