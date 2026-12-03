import { messageOf, useRunActed } from "@nightshift/client";
import {
	HARNESS_CATALOG,
	QUICK_RUN_HARNESS,
	singleAgentFlow,
} from "@nightshift/flows";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@nightshift/ui/components/dialog";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@nightshift/ui/components/tabs";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { MessageSquareTextIcon, WorkflowIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { harnessInfo } from "@/features/agents";
import {
	type AgentChoice,
	PickFlowRunForm,
	requestAgent,
} from "@/features/flows";
import { useHasFolder } from "@/features/projects";
import type { PermissionMode } from "@/shared/api";
import { orpc } from "@/shared/api";
import { CleanerWaitField, ForecastBars } from "@/shared/energy";
import { formatTime } from "@/shared/format";
import { heldStartQueries, runMutations, runQueries } from "../queries";
import { profileHere } from "./profile-here";
import { DEFAULT_PERMISSION, QuickRunPrompt } from "./quick-run-prompt";

type QuickRunMode = "flow" | "prompt";

export function QuickRunDialog({
	projectId,
	open,
	onOpenChange,
}: {
	projectId: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const navigate = useNavigate();
	const runActed = useRunActed({ orpc });
	const [prompt, setPrompt] = useState("");
	const [agent, setAgent] = useState<AgentChoice>({
		harness: QUICK_RUN_HARNESS,
		model: HARNESS_CATALOG[QUICK_RUN_HARNESS].defaultModel,
	});
	const [permissionMode, setPermissionMode] = useState<PermissionMode | null>(
		null,
	);
	const [baseRef, setBaseRef] = useState("");
	const withFolder = useHasFolder(projectId);
	const [flowError, setFlowError] = useState<string | null>(null);
	const [mode, setMode] = useState<QuickRunMode>("flow");
	const [flowName, setFlowName] = useState<string | null>(null);
	const id = useId();
	const [wait, setWait] = useState("");
	const preview = useQuery({
		...heldStartQueries.preview({ waitMinutes: Number(wait || 60) }),
		enabled: open && wait !== "",
	});
	const waitsFor =
		wait !== "" && preview.data?.pick && !preview.data.pick.now
			? preview.data.pick.at
			: null;

	const startRun = useMutation(
		runMutations.start({
			onSuccess: (run) => {
				runActed(run.id);
				void navigate({ to: "/runs/$runId", params: { runId: run.id } });
			},
		}),
	);

	const holdRun = useMutation(
		runMutations.hold({
			onSuccess: (result) => {
				if (result.kind === "run") {
					runActed(result.runId);
					void navigate({
						to: "/runs/$runId",
						params: { runId: result.runId },
					});
					return;
				}
				onOpenChange(false);
				toast.success("Waits for a cleaner hour", {
					description: `Starts about ${formatTime(result.held.startAt)}. You can start it sooner from Runs.`,
				});
			},
		}),
	);
	const starting = startRun.isPending || holdRun.isPending;

	const devices = useQuery({
		...runQueries.devices(projectId),
		enabled: open && agent.profile !== undefined,
		meta: { quietErrors: true },
	});

	const canSubmit = prompt.trim() !== "" && !starting && !devices.isLoading;

	const submit = () => {
		if (!canSubmit) return;
		let flow: ReturnType<typeof singleAgentFlow>;
		try {
			const { profile: picked, ...chosen } = requestAgent(
				agent,
				(harness) => harnessInfo(harness).defaultModel,
			);
			const profile =
				picked === undefined
					? undefined
					: profileHere(picked, devices.data ?? []);
			if (profile === null) {
				setFlowError(
					`Night Shift cannot find the profile "${picked}" on this computer. Pick another profile.`,
				);
				return;
			}
			flow = singleAgentFlow({
				prompt: prompt.trim(),
				...chosen,
				profile,
				permissionMode:
					permissionMode ??
					(profile === undefined ? DEFAULT_PERMISSION : undefined),
			});
		} catch (error) {
			setFlowError(`Could not build the run: ${messageOf(error)}`);
			return;
		}
		setFlowError(null);
		const ref = (withFolder && baseRef.trim()) || "";
		const request = { projectId, flow, ...(ref ? { baseRef: ref } : {}) };
		if (wait !== "") {
			holdRun.mutate({ start: request, waitMinutes: Number(wait) });
			return;
		}
		startRun.mutate(request);
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg md:max-w-3xl lg:max-w-5xl xl:max-w-6xl">
				<DialogHeader>
					<DialogTitle>Quick run</DialogTitle>
					<DialogDescription>
						{withFolder
							? "Run a flow, or give one agent a prompt. The run works on a new branch in its own copy of the project."
							: "Run a flow, or give one agent a prompt."}
					</DialogDescription>
				</DialogHeader>

				<Tabs
					value={mode}
					onValueChange={(value) => setMode(value as QuickRunMode)}
					className="gap-6"
				>
					<TabsList className="w-full">
						<TabsTrigger value="flow">
							<WorkflowIcon data-icon="inline-start" />
							Flow
						</TabsTrigger>
						<TabsTrigger value="prompt">
							<MessageSquareTextIcon data-icon="inline-start" />
							Prompt
						</TabsTrigger>
					</TabsList>
					<TabsContent value="flow" className="grid gap-6">
						<PickFlowRunForm
							projectId={projectId}
							flowName={flowName}
							onFlowNameChange={setFlowName}
							onStarted={() => onOpenChange(false)}
						/>
					</TabsContent>
					<TabsContent value="prompt">
						<QuickRunPrompt
							projectId={projectId}
							prompt={prompt}
							onPromptChange={setPrompt}
							agent={agent}
							onAgentChange={setAgent}
							permissionMode={permissionMode}
							onPermissionModeChange={setPermissionMode}
							baseRef={baseRef}
							onBaseRefChange={setBaseRef}
							withFolder={withFolder}
							starting={starting}
							startLabel={
								waitsFor === null ? null : `Start about ${formatTime(waitsFor)}`
							}
							error={
								flowError ??
								startRun.error?.message ??
								holdRun.error?.message ??
								null
							}
							onSubmit={submit}
							when={
								<CleanerWaitField
									id={id}
									minutes={wait}
									onChange={setWait}
									from="now"
									forecast={
										<ForecastBars
											hours={preview.data?.hours ?? []}
											picked={waitsFor}
										/>
									}
								/>
							}
						/>
					</TabsContent>
				</Tabs>
			</DialogContent>
		</Dialog>
	);
}
