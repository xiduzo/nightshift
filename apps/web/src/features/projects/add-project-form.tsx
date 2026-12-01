import type { ApiOutputs } from "@nightshift/client";
import { starterAgents } from "@nightshift/flows";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@nightshift/ui/components/alert";
import { Button } from "@nightshift/ui/components/button";
import { Checkbox } from "@nightshift/ui/components/checkbox";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@nightshift/ui/components/dialog";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldError,
	FieldGroup,
	FieldLabel,
} from "@nightshift/ui/components/field";
import { Input } from "@nightshift/ui/components/input";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { Spinner } from "@nightshift/ui/components/spinner";
import { Tabs, TabsList, TabsTrigger } from "@nightshift/ui/components/tabs";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
	CircleAlertIcon,
	FolderGitIcon,
	FolderOpenIcon,
	PlusIcon,
} from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import {
	FlowAgentsStep,
	useFlowAgents,
} from "@/features/agents/flow-agents-step";
import { GitHubCopyStatus, GitHubRepoField } from "./github-repo-field";
import { ProjectReadiness } from "./project-readiness";
import { projectMutations, projectQueries } from "./queries";

type Source = "folder" | "github" | "none";

const STARTER_AGENTS = starterAgents();

export function AddProjectDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-md">
				{open ? <AddProjectForm onAdded={() => onOpenChange(false)} /> : null}
			</DialogContent>
		</Dialog>
	);
}

type ProjectSources = ApiOutputs["projects"]["sources"];

function AddProjectForm({ onAdded }: { onAdded?: () => void }) {
	const sources = useQuery(projectQueries.sources());
	if (sources.data) {
		return <AddProjectFields sources={sources.data} onAdded={onAdded} />;
	}
	return (
		<>
			<DialogHeader>
				<DialogTitle>Add project</DialogTitle>
			</DialogHeader>
			{sources.error ? (
				<Alert variant="destructive">
					<CircleAlertIcon />
					<AlertTitle>Night Shift could not check this computer</AlertTitle>
					<AlertDescription>{sources.error.message}</AlertDescription>
				</Alert>
			) : (
				<div className="flex justify-center py-6">
					<Spinner aria-label="Checking this computer" />
				</div>
			)}
			<DialogFooter>
				<DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
				{sources.error ? (
					<Button onClick={() => void sources.refetch()}>Try again</Button>
				) : null}
			</DialogFooter>
		</>
	);
}

function AddProjectFields({
	sources,
	onAdded,
}: {
	sources: ProjectSources;
	onAdded: (() => void) | undefined;
}) {
	const id = useId();
	const { folderPicker } = sources;
	const [chosen, setChosen] = useState<Source | null>(null);
	const source: Source =
		chosen === "none" || chosen === "github"
			? chosen
			: folderPicker
				? "folder"
				: "github";

	const [folderPath, setFolderPath] = useState("");
	const [repo, setRepo] = useState("");
	const [name, setName] = useState("");
	const [starters, setStarters] = useState(true);
	const agents = useFlowAgents(STARTER_AGENTS);
	const [addWhenReady, setAddWhenReady] = useState(false);

	const chooseFolder = useMutation(
		projectMutations.chooseFolder({
			onSuccess: (path) => {
				if (path) setFolderPath(path);
			},
		}),
	);

	const startCopy = useMutation(projectMutations.cloneFromGitHub());
	const copyRepo = startCopy.data?.repo ?? "";
	const copyStatus = useQuery({
		...projectQueries.gitHubClone(copyRepo),
		enabled: startCopy.data?.state === "cloning",
	});
	const copy = copyStatus.data ?? startCopy.data ?? null;
	const copying = startCopy.isPending || copy?.state === "cloning";
	const copyProblem =
		startCopy.error?.message ??
		(copy?.state === "failed" ? copy.problem : null) ??
		(copyStatus.data === null && !copyStatus.isFetching && startCopy.data
			? "Night Shift stopped copying the repository. Try again."
			: null);
	const gitHubPath = copy?.state === "done" ? copy.path : "";

	const repoPath =
		source === "folder" ? folderPath : source === "github" ? gitHubPath : "";

	const addProject = useMutation(
		projectMutations.add({
			onSuccess: (project, variables) => {
				toast.success(
					`Added ${project.name}`,
					variables.starters
						? { description: "Its starter flows are in its flow list." }
						: undefined,
				);
				setFolderPath("");
				setRepo("");
				setName("");
				startCopy.reset();
				onAdded?.();
			},
		}),
	);

	const addWithoutFolder = useMutation(
		projectMutations.addWithoutFolder({
			onSuccess: (project) => {
				toast.success(`Added ${project.name}`);
				setName("");
				onAdded?.();
			},
		}),
	);

	const readiness = useQuery({
		...projectQueries.check(repoPath),
		enabled: repoPath !== "",
	});
	const ready = readiness.data?.ready === true;
	const missesTools = readiness.data?.toolsInstall != null;

	const folderName = folderPath.split("/").at(-1) || folderPath;
	const repoName = (copy?.repo ?? repo).split("/").at(-1)?.trim() ?? "";
	const defaultName = source === "folder" ? folderName : repoName;

	const add = () =>
		addProject.mutate({
			repoPath,
			name: name.trim() || (source === "github" ? repoName : undefined),
			starters,
			agents: starters ? agents.choices : undefined,
		});

	useEffect(() => {
		if (!addWhenReady || source !== "github") return;
		if (copy?.state === "failed" || startCopy.error) setAddWhenReady(false);
		else if (readiness.data && !readiness.isFetching) {
			setAddWhenReady(false);
			if (readiness.data.ready && !addProject.isPending) add();
		}
	});

	const submit = () => {
		if (source === "none") {
			if (name.trim() && !addWithoutFolder.isPending) {
				addWithoutFolder.mutate({ name: name.trim() });
			}
			return;
		}
		if (source === "folder") {
			if (folderPath && ready) add();
			return;
		}
		if (gitHubPath) {
			if (ready) add();
			return;
		}
		if (!repo.trim() || copying) return;
		setAddWhenReady(true);
		startCopy.mutate({ repo: repo.trim() });
	};

	const adding = addProject.isPending || addWithoutFolder.isPending;
	const busy = adding || (source === "github" && copying);
	const canSubmit =
		source === "none"
			? name.trim() !== ""
			: source === "folder"
				? Boolean(folderPath) && ready
				: gitHubPath
					? ready
					: repo.trim() !== "";

	return (
		<form
			className="contents"
			onSubmit={(event) => {
				event.preventDefault();
				submit();
			}}
		>
			<DialogHeader>
				<DialogTitle>Add project</DialogTitle>
				<DialogDescription>
					{folderPicker
						? "Choose a folder on this computer, copy a repository from GitHub, or start without a folder. Runs do not change the files in your folder."
						: "Copy a repository from GitHub to this computer, or start without a folder."}
				</DialogDescription>
			</DialogHeader>
			<FieldGroup className="gap-5">
				<Tabs
					value={source}
					onValueChange={(next) => setChosen(next as Source)}
				>
					<TabsList className="w-full">
						{folderPicker ? (
							<TabsTrigger value="folder">Folder</TabsTrigger>
						) : null}
						<TabsTrigger value="github">GitHub</TabsTrigger>
						<TabsTrigger value="none">No folder</TabsTrigger>
					</TabsList>
				</Tabs>
				{source === "none" ? null : source === "folder" ? (
					<Field data-invalid={chooseFolder.error ? true : undefined}>
						<FieldLabel>Folder</FieldLabel>
						{folderPath ? (
							<Item variant="outline" size="sm">
								<ItemMedia variant="icon">
									<FolderGitIcon />
								</ItemMedia>
								<ItemContent className="min-w-0">
									<ItemTitle>{folderName}</ItemTitle>
									<ItemDescription
										className="truncate font-mono"
										title={folderPath}
									>
										{folderPath}
									</ItemDescription>
								</ItemContent>
								<ItemActions>
									<Button
										type="button"
										variant="ghost"
										size="sm"
										disabled={chooseFolder.isPending}
										onClick={() => chooseFolder.mutate()}
									>
										{chooseFolder.isPending ? (
											<Spinner data-icon="inline-start" />
										) : null}
										Change
									</Button>
								</ItemActions>
							</Item>
						) : (
							<Button
								type="button"
								variant="outline"
								disabled={chooseFolder.isPending}
								onClick={() => chooseFolder.mutate()}
								autoFocus
							>
								{chooseFolder.isPending ? (
									<Spinner data-icon="inline-start" />
								) : (
									<FolderOpenIcon data-icon="inline-start" />
								)}
								{chooseFolder.isPending ? "Choosing…" : "Choose folder…"}
							</Button>
						)}
						{chooseFolder.error ? (
							<FieldError>{chooseFolder.error.message}</FieldError>
						) : null}
					</Field>
				) : (
					<>
						<GitHubRepoField
							id={`${id}-repo`}
							access={sources.gitHub}
							value={repo}
							onChange={(next) => {
								setRepo(next);
								if (startCopy.data || startCopy.error) startCopy.reset();
								setAddWhenReady(false);
							}}
							disabled={copying}
							error={copyProblem}
						/>
						{copy && copy.state !== "failed" ? (
							<GitHubCopyStatus
								repo={copy.repo}
								copying={copy.state === "cloning"}
								reused={copy.state === "done" && copy.reused}
							/>
						) : null}
					</>
				)}
				{repoPath && readiness.data && (!ready || missesTools) ? (
					<ProjectReadiness
						readiness={readiness.data}
						checking={readiness.isFetching}
						onRecheck={() => void readiness.refetch()}
						onUseFolder={setFolderPath}
					/>
				) : null}
				{readiness.error ? (
					<FieldError>{readiness.error.message}</FieldError>
				) : null}
				<Field>
					<FieldLabel htmlFor={`${id}-name`}>
						Name
						{source === "none" ? null : (
							<>
								{" "}
								<span className="font-normal text-muted-foreground">
									(optional)
								</span>
							</>
						)}
					</FieldLabel>
					<Input
						id={`${id}-name`}
						value={name}
						onChange={(event) => setName(event.target.value)}
						placeholder={(source !== "none" && defaultName) || "Project name"}
						autoComplete="off"
						required={source === "none"}
						maxLength={source === "none" ? 100 : undefined}
						aria-describedby={source === "none" ? `${id}-name-hint` : undefined}
					/>
					{source === "none" ? (
						<FieldDescription id={`${id}-name-hint`}>
							For work that needs no files of its own, such as research or
							outreach. Each run starts with no files.
						</FieldDescription>
					) : null}
				</Field>
				{source === "none" ? null : (
					<StartersField
						id={`${id}-starters`}
						starters={starters}
						onStartersChange={setStarters}
						agents={agents}
					/>
				)}
				{addProject.error ? (
					<FieldError>{addProject.error.message}</FieldError>
				) : null}
				{addWithoutFolder.error ? (
					<FieldError>{addWithoutFolder.error.message}</FieldError>
				) : null}
			</FieldGroup>
			<DialogFooter>
				<DialogClose render={<Button variant="outline" type="button" />}>
					Cancel
				</DialogClose>
				<Button type="submit" disabled={!canSubmit || busy}>
					{busy ? (
						<Spinner data-icon="inline-start" />
					) : (
						<PlusIcon data-icon="inline-start" />
					)}
					{adding
						? "Adding…"
						: source === "github" && copying
							? "Copying…"
							: "Add project"}
				</Button>
			</DialogFooter>
		</form>
	);
}

function StartersField({
	id,
	starters,
	onStartersChange,
	agents,
}: {
	id: string;
	starters: boolean;
	onStartersChange: (starters: boolean) => void;
	agents: ReturnType<typeof useFlowAgents>;
}) {
	return (
		<>
			<Field orientation="horizontal">
				<Checkbox
					id={id}
					checked={starters}
					onCheckedChange={(checked) => onStartersChange(checked === true)}
				/>
				<FieldContent>
					<FieldLabel htmlFor={id}>Add the starter flows</FieldLabel>
					<FieldDescription>
						Small flows to change and run, for example scout and pick, or draft
						slides.
					</FieldDescription>
				</FieldContent>
			</Field>
			{starters ? <FlowAgentsStep step={agents} /> : null}
		</>
	);
}
